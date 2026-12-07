'use strict';
// CHAD v13 Crew dev server: same API as worker.js, in memory (optional JSON file). Localhost tests only.
// Usage: node server/dev-server.cjs [port] [storeFile]   Test hooks: GET /__store (dump), POST /__down, POST /__up.
const http = require('http');
const fs = require('fs');
const core = require('../crewcore13.js');

function memoryStore(file, ownerInvite) {
  const db = { devices: [], results: {}, photos: {}, nonces: {} };
  if (file && fs.existsSync(file)) Object.assign(db, JSON.parse(fs.readFileSync(file, 'utf8')));
  const persist = () => { if (file) fs.writeFileSync(file, JSON.stringify(db)); };
  return {
    db,
    ...(ownerInvite ? { async authorizeOwner(invite) { return invite === ownerInvite; } } : {}),
    async members() { return core.MEMBERS.filter(m => !m.slot).map(({ id, name, owner }) => ({ id, name, owner: !!owner })); },
    async seenNonce(n, ts) {
      const cut = Date.now() - 10 * 60 * 1000;
      for (const k of Object.keys(db.nonces)) if (db.nonces[k] < cut) delete db.nonces[k];
      if (db.nonces[n]) return true; db.nonces[n] = ts; return false;
    },
    async devices() { return db.devices.map(d => Object.assign({}, d)); },
    async putDevice(dev) { const i = db.devices.findIndex(d => d.id === dev.id); if (i < 0) db.devices.push(dev); else db.devices[i] = dev; persist(); },
    async getResult(m, day) { return db.results[m + '|' + day] || null; },
    async putResult(r) { db.results[r.memberId + '|' + r.day] = r; persist(); },
    async listResults(since) { return Object.values(db.results).filter(r => r.day >= since); },
    async putPhoto(p) { db.photos[p.memberId + '|' + p.day] = p; persist(); },
    async listPhotos(since) { return Object.values(db.photos).filter(p => p.day >= since); }
  };
}

function start(port = 0, file, ownerInvite) {
  const store = memoryStore(file, ownerInvite);
  let down = false;
  const server = http.createServer((req, res) => {
    const origin = req.headers.origin || '';
    const cors = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ? {
      'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET,POST,OPTIONS',
      'access-control-allow-headers': 'content-type,x-crew-key,x-crew-ts,x-crew-nonce,x-crew-sig', 'access-control-max-age': '600'
    } : {};
    let body = '';
    req.on('data', c => { body += c; if (body.length > 64e3) req.destroy(); });
    req.on('end', async () => {
      const path = req.url.split('?')[0];
      const send = (status, data) => { res.writeHead(status, Object.assign({ 'content-type': 'application/json' }, cors)); res.end(data == null ? '' : JSON.stringify(data)); };
      if (path === '/__store') return send(200, store.db);
      if (path === '/__down') { down = true; return send(200, { down }); }
      if (path === '/__up') { down = false; return send(200, { down }); }
      if (down) { res.destroy(); return; }
      const today = req.headers['x-test-today'] || undefined; // test-only fake clock for week rollover
      try { const out = await core.handle(store, { method: req.method, path, headers: req.headers, body, today }); send(out.status, out.body); }
      catch (err) { send(500, { error: 'server' }); }
    });
  });
  return new Promise(r => server.listen(port, '127.0.0.1', () => r({ server, store, port: server.address().port })));
}

if (require.main === module) start(Number(process.argv[2]) || 8787, process.argv[3]).then(s => console.log('crew dev server on http://127.0.0.1:' + s.port));
module.exports = { start, memoryStore };
