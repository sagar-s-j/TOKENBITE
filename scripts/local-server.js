const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const handlers = {
  '/api/auth': require('../api/auth'),
  '/api/orders': require('../api/orders'),
  '/api/history': require('../api/history'),
  '/api/hotels': require('../api/hotels'),
  '/api/menu': require('../api/menu'),
  '/api/health': require('../api/health')
};

function responseAdapter(res) {
  return {
    status(code) { res.statusCode = code; return this; },
    json(body) {
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(body));
    }
  };
}

function serverRequest(req, body) {
  return { method: req.method, headers: req.headers, body, socket: req.socket };
}

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const handler = handlers[pathname];
  if (!handler) {
    if (pathname === '/' || pathname === '/index.html') {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      return fs.createReadStream(path.join(__dirname, '..', 'index.html')).pipe(res);
    }
    res.statusCode = 404;
    return res.end('Not found');
  }

  let data = '';
  req.setEncoding('utf8');
  req.on('data', chunk => { data += chunk; });
  req.on('end', async () => {
    let body;
    if (data) {
      try { body = JSON.parse(data); } catch { body = data; }
    }
  const request = serverRequest(req, body);
    request.query = Object.fromEntries(new URL(req.url, 'http://localhost').searchParams);
    try { await handler(request, responseAdapter(res)); }
    catch (error) {
      console.error(error);
      if (!res.writableEnded) {
        res.statusCode = 500;
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: { code: 'server_error', message: 'Internal server error.' } }));
      }
    }
  });
});

const port = Number(process.env.PORT || 3000);
server.listen(port, '0.0.0.0', () => console.log(`TOKENBITE local server listening on http://0.0.0.0:${port}`));
