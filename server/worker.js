// CHAD v13 Crew — Cloudflare Worker + D1. Private signed leaderboard.
// Bundle with crewcore13.js (wrangler resolves the import). Binding: env.DB (D1). Var: env.ALLOWED_ORIGIN (the app origin).
import core from '../crewcore13.js';
import { askCoach, scanFood } from './coach.js';

function d1Store(db, inviteDigest, memberPin) {
  return {
    ...(memberPin ? {
      async authorizeMemberPin(pin, now) {
        if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) return 'pin-required';
        const count = await db.prepare(`INSERT INTO crew_pin_attempts(id, minute, attempts) VALUES (1, ?, 1)
          ON CONFLICT(id) DO UPDATE SET minute = excluded.minute,
            attempts = CASE WHEN minute = excluded.minute THEN attempts + 1 ELSE 1 END
          WHERE minute != excluded.minute OR attempts < 8`).bind(Math.floor(now / 60000)).run();
        if (!count.meta.changes) return 'pin-limit';
        let diff = 0;
        for (let i = 0; i < 6; i++) diff |= pin.charCodeAt(i) ^ memberPin.charCodeAt(i);
        return diff ? 'wrong-pin' : null;
      }
    } : {}),
    async authorizeOwner(invite) {
      if (!inviteDigest || typeof invite !== "string" || !/^[0-9a-f]{64}$/.test(invite)) return false;
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(invite));
      return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("") === inviteDigest;
    },
    async members() { return (await db.prepare('SELECT id, name, owner FROM members ORDER BY sort').all()).results.map(m => ({ id: m.id, name: m.name, owner: !!m.owner })); },
    async seenNonce(nonce, ts) {
      await db.prepare('DELETE FROM nonces WHERE ts < ?').bind(Date.now() - 10 * 60 * 1000).run();
      const r = await db.prepare('INSERT OR IGNORE INTO nonces (nonce, ts) VALUES (?, ?)').bind(nonce, ts).run();
      return !r.meta.changes; // already present -> replay
    },
    async devices() { return (await db.prepare('SELECT id, key, member_id, status, owner, at FROM devices').all()).results.map(d => ({ id: d.id, key: d.key, memberId: d.member_id, status: d.status, owner: !!d.owner, at: d.at })); },
    async joinDevice(d) {
      await db.prepare(`INSERT INTO devices (id, key, member_id, status, owner, at) VALUES (?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET status = excluded.status
        WHERE status = 'pending' AND devices.member_id = excluded.member_id AND excluded.status = 'approved'`)
        .bind(d.id, d.key, d.memberId, d.status, d.owner ? 1 : 0, d.at).run();
      const updated = await db.prepare('SELECT status, owner FROM devices WHERE id = ?').bind(d.id).first();
      return { ...d, status: updated.status, owner: !!updated.owner };
    },
    async putDevice(d) {
      await db.prepare('INSERT INTO devices (id, key, member_id, status, owner, at) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status = excluded.status')
        .bind(d.id, d.key, d.memberId, d.status, d.owner ? 1 : 0, d.at).run();
    },
    async getResult(m, day) {
      const r = await db.prepare('SELECT ver, device_id FROM results WHERE member_id = ? AND day = ?').bind(m, day).first();
      return r ? { ver: r.ver, deviceId: r.device_id } : null;
    },
    async putResult(r) {
      await db.prepare('INSERT INTO results (member_id, day, logged, protein_hit, ver, device_id) VALUES (?,?,?,?,?,?) ON CONFLICT(member_id, day) DO UPDATE SET logged = excluded.logged, protein_hit = excluded.protein_hit, ver = excluded.ver, device_id = excluded.device_id WHERE excluded.ver > results.ver OR (excluded.ver = results.ver AND excluded.device_id > results.device_id)')
        .bind(r.memberId, r.day, r.logged ? 1 : 0, r.proteinHit ? 1 : 0, r.ver, r.deviceId).run();
    },
    async listResults(since) { return (await db.prepare('SELECT member_id, day, logged, protein_hit FROM results WHERE day >= ?').bind(since).all()).results.map(r => ({ memberId: r.member_id, day: r.day, logged: !!r.logged, proteinHit: !!r.protein_hit })); },
    async putPhoto(p) {
      await db.prepare('INSERT INTO photos (member_id, day, status, score, category, method, ver) VALUES (?,?,?,?,?,?,?) ON CONFLICT(member_id, day) DO UPDATE SET status = excluded.status, score = excluded.score, category = excluded.category, method = excluded.method, ver = excluded.ver WHERE excluded.ver >= photos.ver')
        .bind(p.memberId, p.day, p.status, p.score, p.category || null, p.method, p.ver).run();
    },
    async listPhotos(since) { return (await db.prepare('SELECT member_id, day, status, score, category, method FROM photos WHERE day >= ?').bind(since).all()).results.map(p => ({ memberId: p.member_id, day: p.day, status: p.status, score: p.score, category: p.category, method: p.method })); }
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin') || '';
    const cors = origin && origin === env.ALLOWED_ORIGIN ? {
      'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET,POST,OPTIONS',
      'access-control-allow-headers': 'content-type,x-crew-key,x-crew-ts,x-crew-nonce,x-crew-sig', 'access-control-max-age': '600', vary: 'origin'
    } : {};
    const url = new URL(request.url);
    const limit = ['/estimate', '/food-scan'].includes(url.pathname) ? 1500000 : 64000;
    if (Number(request.headers.get('content-length')) > limit) return new Response(null, { status: 413, headers: cors });
    const body = request.method === 'GET' || request.method === 'OPTIONS' ? '' : await request.text();
    if (body.length > limit) return new Response('{"error":"too-large"}', { status: 413, headers: cors });
    try {
      const store = d1Store(env.DB, env.OWNER_INVITE_DIGEST, env.CREW_MEMBER_PIN);
      const out = url.pathname === '/food-scan' && request.method !== 'OPTIONS'
        ? await scanFood(request, body, env)
        : ['/coach', '/estimate'].includes(url.pathname) && request.method !== 'OPTIONS'
          ? await askCoach(request, body, env, store)
        : await core.handle(store, { method: request.method, path: url.pathname, headers: request.headers, body });
      return new Response(out.body == null ? null : JSON.stringify(out.body), { status: out.status, headers: Object.assign({ 'content-type': 'application/json', 'cache-control': 'no-store' }, cors) });
    } catch (err) {
      return new Response('{"error":"server"}', { status: 500, headers: cors });
    }
  }
};
