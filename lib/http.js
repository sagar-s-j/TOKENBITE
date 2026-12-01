function json(res, status, body) {
  res.status(status).json(body);
}

function ok(res, body) {
  json(res, 200, body);
}

function fail(res, status, message, code = 'error', details) {
  const body = { error: { code, message } };
  if (details !== undefined) body.error.details = details;
  json(res, status, body);
}

function getBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body); } catch { return null; }
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  const host = req.headers.host;
  try { return new URL(origin).host === host; } catch { return false; }
}

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  return (Array.isArray(forwarded) ? forwarded[0] : String(forwarded || '').split(',')[0]).trim() || req.socket?.remoteAddress || null;
}

module.exports = { json, ok, fail, getBody, sameOrigin, clientIp };
