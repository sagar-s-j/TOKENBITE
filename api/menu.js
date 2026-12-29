const { getPool } = require('../lib/db');
const { fail, sameOrigin } = require('../lib/http');

module.exports = async function handler(req, res) {
  if (!sameOrigin(req)) return fail(res, 403, 'Cross-origin requests are not allowed.', 'origin_forbidden');
  if (req.method !== 'GET') return fail(res, 405, 'Method not allowed.', 'method_not_allowed');
  const hotelId = String(req.query?.hotel || '').trim();
  if (!hotelId) return fail(res, 400, 'A hotel ID is required.', 'validation_error');
  try {
    const result = await getPool().query(
      'SELECT id, name, price, emoji, available FROM menu_items WHERE hotel_id = $1 ORDER BY id', [hotelId]
    );
    return res.status(200).json({ menu: result.rows });
  } catch (error) {
    console.error('menu error', error);
    return fail(res, 500, 'Unable to load the menu right now.', 'server_error');
  }
};
