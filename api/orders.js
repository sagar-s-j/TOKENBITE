const crypto = require('node:crypto');
const { getPool } = require('../lib/db');
const { requireAuth } = require('../lib/auth');
const { fail, getBody, sameOrigin } = require('../lib/http');

const PAY_METHODS = new Set(['UPI / GPay', 'Card', 'Wallet', 'Pay at counter']);
const STATUSES = new Set(['Completed', 'Rejected']);

function normalizeItems(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) return null;
  const result = [];
  for (const item of items) {
    const name = String(item.name || item.n || '').trim();
    const quantity = Number(item.quantity ?? item.q);
    if (!name || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) return null;
    result.push({ name, quantity });
  }
  return result;
}

async function uniqueToken(client) {
  for (let i = 0; i < 20; i += 1) {
    const token = `T${100 + crypto.randomInt(900)}`;
    const exists = await client.query('SELECT 1 FROM orders WHERE token = $1', [token]);
    if (!exists.rowCount) return token;
  }
  throw new Error('Could not generate a unique order token');
}

function serialize(row) {
  return {
    id: row.id,
    token: row.token,
    hotelId: row.hotel_id,
    hotelName: row.hotel_name,
    userId: row.user_id,
    userName: row.user_name,
    phone: row.phone,
    items: row.items,
    total: row.total,
    payMethod: row.pay_method,
    status: row.status,
    unavailable: row.unavailable,
    createdAt: row.created_at
  };
}

async function getOrder(client, idOrToken) {
  const result = await client.query(
    `SELECT o.*, h.name AS hotel_name FROM orders o JOIN hotels h ON h.id = o.hotel_id
     WHERE o.id::text = $1 OR o.token = $1 LIMIT 1`, [String(idOrToken)]
  );
  return result.rows[0];
}

module.exports = async function handler(req, res) {
  if (!sameOrigin(req)) return fail(res, 403, 'Cross-origin requests are not allowed.', 'origin_forbidden');
  const pool = getPool();
  const auth = requireAuth(req, res, ['customer', 'owner']);
  if (!auth) return;

  if (req.method === 'GET') {
    if (auth.role === 'customer') {
      const result = await pool.query(
        `SELECT o.*, h.name AS hotel_name FROM orders o JOIN hotels h ON h.id = o.hotel_id
         WHERE o.user_id = $1 ORDER BY o.created_at DESC LIMIT 100`, [auth.sub]
      );
      return res.status(200).json({ orders: result.rows.map(serialize) });
    }
    const result = await pool.query(
      `SELECT o.*, h.name AS hotel_name FROM orders o JOIN hotels h ON h.id = o.hotel_id
       WHERE o.hotel_id = $1 ORDER BY o.created_at DESC LIMIT 100`, [auth.profile.hotelId]
    );
    return res.status(200).json({ orders: result.rows.map(serialize) });
  }

  if (req.method === 'POST') {
    if (auth.role !== 'customer') return fail(res, 403, 'Only customers can place orders.', 'forbidden');
    const body = getBody(req);
    if (!body) return fail(res, 400, 'Request body must be valid JSON.', 'invalid_json');
    const hotelId = String(body.hotelId || body.hotel || '').trim();
    const items = normalizeItems(body.items);
    const payMethod = String(body.payMethod || body.pay || '').trim();
    if (!hotelId || !items || !PAY_METHODS.has(payMethod)) return fail(res, 400, 'Hotel, items, and a valid payment method are required.', 'validation_error');

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const userResult = await client.query('SELECT id, name, phone FROM users WHERE id = $1 FOR SHARE', [auth.sub]);
      if (!userResult.rowCount) { await client.query('ROLLBACK'); return fail(res, 401, 'Your account no longer exists.', 'unauthorized'); }
      const menuResult = await client.query(
        `SELECT name, price, emoji, available FROM menu_items WHERE hotel_id = $1 AND name = ANY($2::text[]) FOR SHARE`,
        [hotelId, items.map(item => item.name)]
      );
      const byName = new Map(menuResult.rows.map(item => [item.name, item]));
      const computed = [];
      let total = 0;
      for (const item of items) {
        const menu = byName.get(item.name);
        if (!menu) { await client.query('ROLLBACK'); return fail(res, 400, `Unknown menu item: ${item.name}.`, 'unknown_item'); }
        if (!menu.available) { await client.query('ROLLBACK'); return fail(res, 409, `${item.name} is currently unavailable.`, 'item_unavailable'); }
        computed.push({ name: menu.name, quantity: item.quantity, price: menu.price, emoji: menu.emoji });
        total += menu.price * item.quantity;
      }
      const token = await uniqueToken(client);
      const inserted = await client.query(
        `INSERT INTO orders (token, hotel_id, user_id, user_name, phone, items, total, pay_method)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
         RETURNING id, token, hotel_id, user_id, user_name, phone, items, total, pay_method, status, unavailable, created_at`,
        [token, hotelId, userResult.rows[0].id, userResult.rows[0].name, userResult.rows[0].phone, JSON.stringify(computed), total, payMethod]
      );
      await client.query('COMMIT');
      const hotel = await pool.query('SELECT name AS hotel_name FROM hotels WHERE id = $1', [hotelId]);
      return res.status(201).json({ order: serialize({ ...inserted.rows[0], hotel_name: hotel.rows[0]?.hotel_name || null }) });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('create order error', error);
      return fail(res, 500, 'Unable to place the order right now.', 'server_error');
    } finally { client.release(); }
  }

  if (req.method === 'PATCH') {
    if (auth.role !== 'owner') return fail(res, 403, 'Only hotel owners can update orders.', 'forbidden');
    const body = getBody(req);
    if (!body) return fail(res, 400, 'Request body must be valid JSON.', 'invalid_json');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const order = await getOrder(client, body.orderId || body.id || body.token);
      if (!order) { await client.query('ROLLBACK'); return fail(res, 404, 'Order not found.', 'not_found'); }
      if (order.hotel_id !== auth.profile.hotelId) { await client.query('ROLLBACK'); return fail(res, 403, 'You do not own this order.', 'forbidden'); }
      let updated;
      if (body.status !== undefined) {
        if (!STATUSES.has(body.status)) { await client.query('ROLLBACK'); return fail(res, 400, 'Status must be Completed or Rejected.', 'validation_error'); }
        updated = await client.query(
          `UPDATE orders SET status = $1 WHERE id = $2 RETURNING *`, [body.status, order.id]
        );
      } else if (body.itemName || body.name) {
        const itemName = String(body.itemName || body.name).trim();
        const items = Array.isArray(order.items) ? order.items : [];
        if (!items.some(item => item.name === itemName)) { await client.query('ROLLBACK'); return fail(res, 400, 'That item is not in this order.', 'unknown_item'); }
        const unavailable = Array.isArray(order.unavailable) ? [...order.unavailable] : [];
        const index = unavailable.indexOf(itemName);
        if (body.unavailable === false && index >= 0) unavailable.splice(index, 1);
        else if (body.unavailable !== false && index < 0) unavailable.push(itemName);
        updated = await client.query('UPDATE orders SET unavailable = $1::jsonb WHERE id = $2 RETURNING *', [JSON.stringify(unavailable), order.id]);
      } else {
        await client.query('ROLLBACK');
        return fail(res, 400, 'Provide a status or item availability update.', 'validation_error');
      }
      await client.query('COMMIT');
      return res.status(200).json({ order: serialize({ ...updated.rows[0], hotel_name: order.hotel_name }) });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('update order error', error);
      return fail(res, 500, 'Unable to update the order right now.', 'server_error');
    } finally { client.release(); }
  }

  return fail(res, 405, 'Method not allowed.', 'method_not_allowed');
};
