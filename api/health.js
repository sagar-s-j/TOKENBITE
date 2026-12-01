const { getPool } = require('../lib/db');

module.exports = async function handler(req, res) {
  try {
    await getPool().query('SELECT 1');
    res.status(200).json({ ok: true });
  } catch (error) {
    res.status(503).json({ ok: false, error: { code: 'database_unavailable', message: 'Database is unavailable.' } });
  }
};
