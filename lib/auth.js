const crypto = require('node:crypto');

const TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

function verifyPassword(password, stored) {
  const [algorithm, saltHex, hashHex] = String(stored || '').split('$');
  if (algorithm !== 'scrypt' || !saltHex || !hashHex) return false;
  try {
    const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), hashHex.length / 2);
    return actual.length === hashHex.length / 2 && crypto.timingSafeEqual(actual, Buffer.from(hashHex, 'hex'));
  } catch { return false; }
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signToken(payload) {
  const header = encode({ alg: 'HS256', typ: 'TOKENBITE' });
  const body = encode(payload);
  const unsigned = `${header}.${body}`;
  const signature = crypto.createHmac('sha256', process.env.JWT_SECRET || '').update(unsigned).digest('base64url');
  return `${unsigned}.${signature}`;
}

function issueToken({ id, role, profile }) {
  const now = Math.floor(Date.now() / 1000);
  return signToken({ sub: String(id), role, profile, iat: now, exp: now + TOKEN_TTL_SECONDS });
}

function verifyToken(token) {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not configured');
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('invalid_token');
  const unsigned = `${parts[0]}.${parts[1]}`;
  const expected = crypto.createHmac('sha256', process.env.JWT_SECRET).update(unsigned).digest();
  const actual = Buffer.from(parts[2], 'base64url');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) throw new Error('invalid_token');
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  if (!payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) throw new Error('expired_token');
  return payload;
}

function bearer(req) {
  const value = req.headers.authorization || '';
  return value.startsWith('Bearer ') ? value.slice(7) : '';
}

function requireAuth(req, res, roles) {
  try {
    const payload = verifyToken(bearer(req));
    if (roles && !roles.includes(payload.role)) {
      res.status(403).json({ error: { code: 'forbidden', message: 'You do not have permission for this action.' } });
      return null;
    }
    return payload;
  } catch (error) {
    res.status(401).json({ error: { code: error.message === 'expired_token' ? 'token_expired' : 'unauthorized', message: error.message === 'expired_token' ? 'Your session has expired. Please log in again.' : 'Authentication required.' } });
    return null;
  }
}

module.exports = { hashPassword, verifyPassword, issueToken, verifyToken, bearer, requireAuth };
