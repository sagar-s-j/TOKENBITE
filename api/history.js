const { getPool } = require('../lib/db');
const { requireAuth } = require('../lib/auth');
const { fail, sameOrigin } = require('../lib/http');

function device(userAgent) {
  const value = String(userAgent || '');
  if (/mobile|android|iphone|ipad/i.test(value)) return 'Mobile device';
  if (/windows/i.test(value)) return 'Windows browser';
  if (/macintosh|mac os/i.test(value)) return 'Mac browser';
  if (/linux/i.test(value)) return 'Linux browser';
  return value ? 'Browser' : 'Unknown device';
}

module.exports = async function handler(req, res) {
  if (!sameOrigin(req)) return fail(res, 403, 'Cross-origin requests are not allowed.', 'origin_forbidden');
  if (req.method !== 'GET') return fail(res, 405, 'Method not allowed.', 'method_not_allowed');
  const auth = requireAuth(req, res, ['customer', 'owner']);
  if (!auth) return;
  try {
    const pool = getPool();
    const result = auth.role === 'customer'
      ? await pool.query(`SELECT role, identifier, success, reason, user_agent, created_at FROM login_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`, [auth.sub])
      : await pool.query(`SELECT role, identifier, success, reason, user_agent, created_at FROM login_history WHERE identifier = $1 ORDER BY created_at DESC LIMIT 100`, [auth.profile.email]);
    return res.status(200).json({ history: result.rows.map(row => ({ role: row.role, identifier: row.identifier, success: row.success, reason: row.reason, device: device(row.user_agent), createdAt: row.created_at })) });
  } catch (error) {
    console.error('history error', error);
    return fail(res, 500, 'Unable to load login history right now.', 'server_error');
  }
};
