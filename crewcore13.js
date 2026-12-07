'use strict';
// CHAD v13: crewcore13.js — pure Crew rules + signed API, shared by the app, the Node dev server and the Cloudflare Worker.
// Only identity and daily results {day, logged, proteinHit} (and opted-in photo results) ever leave the device.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CHADCrewCore = api;
})(typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : null), function () {
  const MEMBERS = [
    { id: 'm1', name: 'Arjunsells', owner: true },
    { id: 'm2', name: 'Dream' },
    { id: 'm3', name: 'Steinbeezy' },
    { id: 'm4', name: 'Friend', slot: true }
  ];
  const WINDOW_DAYS = 60, SKEW_MS = 5 * 60 * 1000;
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

  // Darwin day keys are plain YYYY-MM-DD strings; date maths happens at UTC noon so DST never matters.
  const toDate = key => new Date(key + 'T12:00:00Z');
  const fromDate = d => d.toISOString().slice(0, 10);
  function shift(key, n) { const d = toDate(key); d.setUTCDate(d.getUTCDate() + n); return fromDate(d); }
  function weekStart(key) { const dow = (toDate(key).getUTCDay() + 6) % 7; return shift(key, -dow); } // Monday
  function darwinDay(date = new Date()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Darwin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  }

  // {logged, proteinHit} for one day of one member's own journal. goalsFn(day) -> {proteinGoal} (dated goal history).
  function dayResult(journal, day, goalsFn) {
    const list = ((journal && journal.entries) || []).filter(e => e && e.day === day);
    const logged = list.length > 0;
    if (!logged) return { logged: false, proteinHit: false };
    const protein = list.reduce((s, e) => s + (Number(e.protein) || 0), 0);
    const goal = Number((goalsFn && goalsFn(day) || {}).proteinGoal) || 0;
    return { logged: true, proteinHit: goal > 0 && protein >= goal - 0.5 };
  }
  function results(journal, today, goalsFn, days = WINDOW_DAYS) {
    const out = {};
    for (let i = 0; i < days; i++) { const d = shift(today, -i); out[d] = dayResult(journal, d, goalsFn); }
    return out;
  }
  const dayPoints = r => (r && r.logged ? 1 + (r.proteinHit ? 1 : 0) : 0);
  // daysMap: {day: {logged, proteinHit}}. Points from Monday of today's week up to today.
  function weekPoints(daysMap, today) {
    let p = 0;
    for (let d = weekStart(today); d <= today; d = shift(d, 1)) p += dayPoints(daysMap[d]);
    return p;
  }
  // Consecutive logged days ending today, or yesterday if today is not logged yet. Crosses weeks.
  function streak(daysMap, today) {
    let d = daysMap[today] && daysMap[today].logged ? today : shift(today, -1), n = 0;
    while (daysMap[d] && daysMap[d].logged) { n++; d = shift(d, -1); }
    return n;
  }
  // rows sorted by points desc; ties share rank and keep member order.
  function board(members, rows, today) {
    const by = {};
    (rows || []).forEach(r => { (by[r.memberId] = by[r.memberId] || {})[r.day] = r; });
    const list = (members || []).map((m, i) => {
      const map = by[m.id] || {};
      return { memberId: m.id, name: m.name, order: i, points: weekPoints(map, today), streak: streak(map, today) };
    }).sort((a, b) => b.points - a.points || a.order - b.order);
    list.forEach(r => { r.rank = 1 + list.filter(o => o.points > r.points).length; r.tied = list.some(o => o !== r && o.points === r.points); });
    return list;
  }
  function weekLabel(today) {
    const a = toDate(weekStart(today)), b = toDate(shift(weekStart(today), 6));
    const f = (d, month) => d.toLocaleDateString('en-AU', Object.assign({ weekday: 'short', day: 'numeric', timeZone: 'UTC' }, month ? { month: 'short' } : {})).replace(',', '');
    return 'This week · ' + f(a, a.getUTCMonth() !== b.getUTCMonth()) + ' – ' + f(b, true);
  }

  /* ---- signing: ECDSA P-256 over method, path, ts, nonce, sha256(body) ---- */
  const enc = s => new TextEncoder().encode(s);
  const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
  const b64u = buf => { let s = ''; new Uint8Array(buf).forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64u = s => { const t = String(s).replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(t + '='.repeat((4 - t.length % 4) % 4)), c => c.charCodeAt(0)); };
  const subtle = () => (globalThis.crypto && globalThis.crypto.subtle);
  const ALG = { name: 'ECDSA', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', hash: 'SHA-256' };
  async function sha256(text) { return hex(await subtle().digest('SHA-256', enc(text))); }
  function canonical(method, path, ts, nonce, bodyHash) { return [String(method).toUpperCase(), path, ts, nonce, bodyHash].join('\n'); }
  async function deviceId(pubB64) { return (await sha256(pubB64)).slice(0, 24); }
  async function exportPublic(publicKey) { return b64u(await subtle().exportKey('raw', publicKey)); }
  // keys: {privateKey, publicKey}. Returns headers to attach.
  async function sign(keys, method, path, bodyText, now = Date.now()) {
    const ts = String(now), nonce = b64u(globalThis.crypto.getRandomValues(new Uint8Array(16)));
    const msg = canonical(method, path, ts, nonce, await sha256(bodyText || ''));
    const sig = await subtle().sign(SIG, keys.privateKey, enc(msg));
    return { 'x-crew-key': await exportPublic(keys.publicKey), 'x-crew-ts': ts, 'x-crew-nonce': nonce, 'x-crew-sig': b64u(sig) };
  }
  async function verify(headers, method, path, bodyText, now = Date.now()) {
    const h = k => (typeof headers.get === 'function' ? headers.get(k) : headers[k]) || '';
    const key = h('x-crew-key'), ts = h('x-crew-ts'), nonce = h('x-crew-nonce'), sig = h('x-crew-sig');
    if (!key || !ts || !nonce || !sig) return { ok: false, why: 'unsigned' };
    if (!(Math.abs(now - Number(ts)) <= SKEW_MS)) return { ok: false, why: 'stale' };
    try {
      const pub = await subtle().importKey('raw', unb64u(key), ALG, false, ['verify']);
      const ok = await subtle().verify(SIG, pub, unb64u(sig), enc(canonical(method, path, ts, nonce, await sha256(bodyText || ''))));
      return ok ? { ok: true, key, nonce, ts: Number(ts), deviceId: await deviceId(key) } : { ok: false, why: 'bad-signature' };
    } catch (err) { return { ok: false, why: 'bad-signature' }; }
  }

  /* ---- API, store-agnostic. Async store methods:
     seenNonce(nonce, ts) -> bool (records it), devices(), putDevice(dev), getResult(memberId, day), putResult(row),
     listResults(sinceDay), putPhoto(row), listPhotos(sinceDay), members() ---- */
  function validRow(r) {
    return r && DAY_RE.test(r.day) && typeof r.logged === 'boolean' && typeof r.proteinHit === 'boolean' && Number.isFinite(Number(r.ver));
  }
  async function handle(store, req) {
    const { method, path } = req, body = req.body || '';
    const reply = (status, data) => ({ status, body: data });
    if (method === 'OPTIONS') return reply(204, null);
    const now = req.now || Date.now();
    const auth = await verify(req.headers, method, path, body, now);
    if (!auth.ok) return reply(401, { error: auth.why });
    if (await store.seenNonce(auth.nonce, auth.ts)) return reply(401, { error: 'replayed' });
    let data = {};
    try { data = body ? JSON.parse(body) : {}; } catch (err) { return reply(400, { error: 'bad-json' }); }
    const members = await store.members();
    const all = await store.devices();
    const dev = all.find(d => d.id === auth.deviceId) || null;
    const today = req.today || darwinDay(new Date(now));
    if (method === 'POST' && path === '/join') {
      const m = members.find(x => x.id === data.memberId);
      if (!m) return reply(400, { error: 'unknown-member' });
      if (dev && (dev.status !== 'pending' || dev.memberId !== m.id || !data.pin)) {
        return reply(200, { device: dev });
      }
      const hasOwner = all.some(d => d.owner);   // any owner row, whatever its status, locks the seat for good
      let owner = m.id === 'm1' && !hasOwner;
      // No invite, no seat: a claim without the private owner proof is only a pending request. It sees nothing and
      // changes nothing until the owner seat is confirmed on the server side, so the owner phone never needs a link.
      if (owner && store.authorizeOwner && !(await store.authorizeOwner(data.ownerInvite))) owner = false;
      let approved = owner;
      if (!owner && m.id !== 'm1' && store.authorizeMemberPin) {
        const error = await store.authorizeMemberPin(data.pin, now);
        if (error) return reply(error === 'pin-limit' ? 429 : 403, { error });
        approved = true;
      }
      if (!approved && all.filter(d => d.status === 'pending').length >= 10) return reply(429, { error: 'too-many-pending' });
      const row = { id: auth.deviceId, key: auth.key, memberId: m.id, status: approved ? 'approved' : 'pending', owner, at: dev?.at || new Date(now).toISOString() };
      if (store.joinDevice) return reply(200, { device: await store.joinDevice(row) });
      await store.putDevice(row);
      return reply(200, { device: row });
    }
    if (!dev) return reply(403, { error: 'not-joined' });
    if (method === 'GET' && path === '/board') {
      const out = { members: members.map(m => Object.assign({}, m, { joined: all.some(d => d.memberId === m.id && d.status === 'approved') })), me: { memberId: dev.memberId, status: dev.status, owner: !!dev.owner }, today };
      if (dev.status !== 'approved') return reply(200, out);
      const since = shift(today, -(WINDOW_DAYS - 1));
      out.results = (await store.listResults(since)).map(r => ({ memberId: r.memberId, day: r.day, logged: !!r.logged, proteinHit: !!r.proteinHit }));
      out.photos = await store.listPhotos(since);
      if (dev.owner) out.pending = all.filter(d => d.status === 'pending').map(d => ({ deviceId: d.id, memberId: d.memberId, at: d.at }));
      return reply(200, out);
    }
    if (dev.status !== 'approved') return reply(403, { error: 'pending' });
    if (method === 'POST' && path === '/approve') {
      if (!dev.owner) return reply(403, { error: 'owner-only' });
      const t = all.find(d => d.id === data.deviceId);
      if (!t) return reply(404, { error: 'no-device' });
      if (t.id === dev.id || t.owner) return reply(400, { error: 'cannot-change-owner' });
      t.status = data.reject ? 'rejected' : 'approved';
      await store.putDevice(t);
      return reply(200, { device: t });
    }
    if (method === 'POST' && path === '/results') {
      const rows = Array.isArray(data.rows) ? data.rows : [];
      if (rows.some(r => !r || r.memberId !== dev.memberId)) return reply(403, { error: 'own-rows-only' });
      if (!rows.every(validRow)) return reply(400, { error: 'bad-row' });
      let applied = 0;
      for (const r of rows) {
        const cur = await store.getResult(r.memberId, r.day), ver = Number(r.ver);
        if (cur && (cur.ver > ver || (cur.ver === ver && String(cur.deviceId) >= dev.id))) continue; // highest ver wins; replay is a no-op
        await store.putResult({ memberId: r.memberId, day: r.day, logged: r.logged, proteinHit: r.proteinHit && r.logged, ver, deviceId: dev.id });
        applied++;
      }
      return reply(200, { applied });
    }
    if (method === 'POST' && path === '/photo') {
      if (!DAY_RE.test(data.day) || !['entered', 'withdrawn'].includes(data.status)) return reply(400, { error: 'bad-photo' });
      const sc = Number(data.score), score = Number.isFinite(sc) ? Math.max(0, Math.min(100, sc)) : 0;   // craft-1 tops out at 100
      const category = ['light', 'sharpness', 'contrast', 'colour'].includes(data.category) ? data.category : null;
      const row = { memberId: dev.memberId, day: data.day, status: data.status, score, category, method: String(data.method || '').slice(0, 40), ver: Number(data.ver) || now };
      await store.putPhoto(row);
      return reply(200, { photo: row });
    }
    return reply(404, { error: 'not-found' });
  }

  return { MEMBERS, WINDOW_DAYS, shift, weekStart, darwinDay, dayResult, results, dayPoints, weekPoints, streak, board, weekLabel,
    sha256, canonical, deviceId, exportPublic, sign, verify, handle, ALG };
});
