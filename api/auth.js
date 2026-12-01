const crypto = require('node:crypto');
const { getPool } = require('../lib/db');
const { hashPassword, verifyPassword, issueToken } = require('../lib/auth');
const { fail, getBody, sameOrigin, clientIp } = require('../lib/http');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\d{10}$/;
const RATE_WINDOW = "15 minutes";
const LOCK_MESSAGE = 'Too many attempts. Try again later.';
const DEFAULT_MENU = [
  ['Masala Dosa', 70, '🥞'], ['Veg Meals', 120, '🍱'], ['Paneer Butter Masala', 160, '🍛'],
  ['Filter Coffee', 25, '☕'], ['Gulab Jamun', 40, '🍮'], ['Fresh Lime Soda', 35, '🍋']
];

function validation(body, action, role) {
  const password = typeof body.password === 'string' ? body.password : '';
  if (role === 'customer') {
    if (!PHONE_RE.test(String(body.phone || ''))) return 'Enter a valid 10-digit phone number.';
    if (action === 'signup' && String(body.name || '').trim().length < 2) return 'Enter your full name.';
  } else {
    if (!EMAIL_RE.test(String(body.email || '').toLowerCase())) return 'Enter a valid email address.';
    if (action === 'signup' && String(body.hotelName || '').trim().length < 2) return 'Enter your hotel name.';
    if (action === 'signup' && String(body.city || '').trim().length < 2) return 'Enter your hotel city.';
    if (action === 'signup' && String(body.cuisine || '').trim().length < 2) return 'Enter your hotel cuisine.';
  }
  if (password.length < 6) return 'Use a password with at least 6 characters.';
  return null;
}

async function logAttempt(client, { role, identifier, userId, success, reason, req }) {
  await client.query(
    `INSERT INTO login_history (role, identifier, user_id, success, reason, ip, user_agent)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [role, identifier, userId || null, success, reason, clientIp(req), req.headers['user-agent'] || null]
  );
}

async function tooManyAttempts(client, identifier) {
  const result = await client.query(
    `SELECT count(*)::int AS failures FROM login_history
     WHERE identifier = $1 AND success = false AND created_at >= now() - $2::interval`,
    [identifier, RATE_WINDOW]
  );
  return result.rows[0].failures >= 5;
}

function profile(role, row) {
  return role === 'customer'
    ? { name: row.name, phone: row.phone }
    : { email: row.email, hotelId: row.hotel_id, hotelName: row.hotel_name };
}

module.exports = async function handler(req, res) {
  if (!sameOrigin(req)) return fail(res, 403, 'Cross-origin requests are not allowed.', 'origin_forbidden');
  if (req.method !== 'POST') return fail(res, 405, 'Method not allowed.', 'method_not_allowed');
  const body = getBody(req);
  if (!body) return fail(res, 400, 'Request body must be valid JSON.', 'invalid_json');

  const action = body.action === 'signup' || body.mode === 'up' ? 'signup' : 'login';
  const role = body.role === 'owner' || body.role === 'o' ? 'owner' : body.role === 'customer' || body.role === 'c' ? 'customer' : null;
  if (!role) return fail(res, 400, 'Role must be customer or owner.', 'invalid_role');
  const error = validation(body, action, role);
  if (error) return fail(res, 400, error, 'validation_error');

  const identifier = role === 'customer' ? String(body.phone) : String(body.email).toLowerCase();
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (action === 'login' && await tooManyAttempts(client, identifier)) {
      await logAttempt(client, { role, identifier, success: false, reason: 'locked', req });
      await client.query('COMMIT');
      return fail(res, 429, LOCK_MESSAGE, 'rate_limited');
    }

    if (action === 'signup') {
      if (role === 'customer') {
        const existing = await client.query('SELECT id FROM users WHERE phone = $1', [identifier]);
        if (existing.rowCount) {
          await logAttempt(client, { role, identifier, success: false, reason: 'already_exists', req });
          await client.query('COMMIT');
          return fail(res, 409, 'This number is already registered. Log in instead.', 'already_exists');
        }
        const result = await client.query(
          'INSERT INTO users (name, phone, password_hash) VALUES ($1, $2, $3) RETURNING id, name, phone',
          [String(body.name).trim(), identifier, hashPassword(body.password)]
        );
        const user = result.rows[0];
        await logAttempt(client, { role, identifier, userId: user.id, success: true, reason: 'signup', req });
        await client.query('COMMIT');
        return res.status(201).json({ token: issueToken({ id: user.id, role, profile: profile(role, user) }), profile: profile(role, user) });
      }

      const existing = await client.query('SELECT id FROM owners WHERE email = $1', [identifier]);
      if (existing.rowCount) {
        await logAttempt(client, { role, identifier, success: false, reason: 'already_exists', req });
        await client.query('COMMIT');
        return fail(res, 409, 'This email is already registered. Log in instead.', 'already_exists');
      }
      const hotelId = `h_${crypto.randomUUID()}`;
      const hotel = await client.query(
        `INSERT INTO hotels (id, name, city, cuisine, rating, eta, emoji, color)
         VALUES ($1, $2, $3, $4, 4.5, 15, $5, $6) RETURNING id, name`,
        [hotelId, String(body.hotelName).trim(), String(body.city).trim(), String(body.cuisine).trim(), body.emoji || '🍽️', body.color || '#FFE3A3']
      );
      for (const item of DEFAULT_MENU) {
        await client.query('INSERT INTO menu_items (hotel_id, name, price, emoji) VALUES ($1, $2, $3, $4)', [hotelId, ...item]);
      }
      const ownerResult = await client.query(
        `INSERT INTO owners (email, password_hash, hotel_id) VALUES ($1, $2, $3)
         RETURNING id, email, hotel_id`,
        [identifier, hashPassword(body.password), hotelId]
      );
      const owner = { ...ownerResult.rows[0], hotel_name: hotel.rows[0].name };
      await logAttempt(client, { role, identifier, userId: owner.id, success: true, reason: 'signup', req });
      await client.query('COMMIT');
      return res.status(201).json({ token: issueToken({ id: owner.id, role, profile: profile(role, owner) }), profile: profile(role, owner) });
    }

    if (role === 'customer') {
      const result = await client.query('SELECT id, name, phone, password_hash FROM users WHERE phone = $1', [identifier]);
      const user = result.rows[0];
      const valid = user && verifyPassword(body.password, user.password_hash);
      if (!valid) {
        await logAttempt(client, { role, identifier, userId: user?.id, success: false, reason: user ? 'wrong_password' : 'not_found', req });
        await client.query('COMMIT');
        return fail(res, 401, 'Phone number or password is incorrect.', 'invalid_credentials');
      }
      await logAttempt(client, { role, identifier, userId: user.id, success: true, reason: 'login', req });
      await client.query('COMMIT');
      return res.status(200).json({ token: issueToken({ id: user.id, role, profile: profile(role, user) }), profile: profile(role, user) });
    }

    const result = await client.query(
      `SELECT o.id, o.email, o.hotel_id, o.password_hash, h.name AS hotel_name
       FROM owners o JOIN hotels h ON h.id = o.hotel_id WHERE o.email = $1`, [identifier]
    );
    const owner = result.rows[0];
    const valid = owner && verifyPassword(body.password, owner.password_hash);
    if (!valid) {
      await logAttempt(client, { role, identifier, userId: owner?.id, success: false, reason: owner ? 'wrong_password' : 'not_found', req });
      await client.query('COMMIT');
      return fail(res, 401, 'Email or password is incorrect.', 'invalid_credentials');
    }
    await logAttempt(client, { role, identifier, userId: owner.id, success: true, reason: 'login', req });
    await client.query('COMMIT');
    return res.status(200).json({ token: issueToken({ id: owner.id, role, profile: profile(role, owner) }), profile: profile(role, owner) });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('auth error', error);
    return fail(res, 500, 'Unable to complete authentication right now.', 'server_error');
  } finally {
    client.release();
  }
};
