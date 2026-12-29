const { getPool } = require('../lib/db');
const { fail, sameOrigin } = require('../lib/http');

module.exports = async function handler(req, res) {
  if (!sameOrigin(req)) return fail(res, 403, 'Cross-origin requests are not allowed.', 'origin_forbidden');
  if (req.method !== 'GET') return fail(res, 405, 'Method not allowed.', 'method_not_allowed');
  try {
    const result = await getPool().query(`
      SELECT h.id, h.name, h.city, h.cuisine, h.rating, h.eta, h.emoji, h.color,
             COALESCE(jsonb_agg(jsonb_build_array(m.name, m.price, m.emoji, m.available) ORDER BY m.id)
               FILTER (WHERE m.id IS NOT NULL), '[]'::jsonb) AS menu
      FROM hotels h
      LEFT JOIN menu_items m ON m.hotel_id = h.id
      GROUP BY h.id
      ORDER BY h.created_at ASC, h.id ASC
    `);
    return res.status(200).json({ hotels: result.rows.map(h => ({ ...h, c: h.color })) });
  } catch (error) {
    console.error('hotels error', error);
    return fail(res, 500, 'Unable to load hotels right now.', 'server_error');
  }
};
