'use strict';
// CHAD v13: crew13.js — "Who's ahead this week?" Standings + private, signed, offline-first sync.
// Only {memberId, day, logged, proteinHit} leaves the device. Logging never waits on the network.
(function () {
  const C = window.CHADCrewCore;
  if (!C) return;
  const liveEndpoint = location.origin === 'https://arjunsells.github.io' ? 'https://chad-crew.rec-calories.workers.dev' : '';
  const ENDPOINT = String(window.CHAD_CREW_ENDPOINT ?? liveEndpoint).replace(/\/$/, '');
  const inviteKey = 'chad.crew13.ownerInvite';
  const fragment = new URLSearchParams(location.hash.slice(1));
  let ownerInvite = fragment.get('owner-invite') || '';
  if (fragment.has('owner-invite')) {
    fragment.delete('owner-invite');
    history.replaceState(history.state, '', location.pathname + location.search + (fragment.size ? '#' + fragment : ''));
  }
  try {
    if (ownerInvite) sessionStorage.setItem(inviteKey, ownerInvite);
    else ownerInvite = sessionStorage.getItem(inviteKey) || '';
  } catch (_) { /* The invite remains available in memory. */ }
  let joining = false, pinMember = null, pinError = '';
  const K = { me: 'chad.crew13.me', pushed: 'chad.crew13.pushed', outbox: 'chad.crew13.outbox', board: 'chad.crew13.board', synced: 'chad.crew13.synced', jwk: 'chad.crew13.jwk' };
  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const listeners = [];
  let mine = {}, lastBoard = read(K.board, null), flushing = null, online = true, choosing = false;

  const today = () => (window.CHADQuest && CHADQuest.dayKey ? CHADQuest.dayKey() : C.darwinDay());
  const memberName = id => ((lastBoard && lastBoard.members) || C.MEMBERS).concat(C.MEMBERS).find(m => m.id === id)?.name || 'You';

  /* ---- device key: non-extractable ECDSA P-256 in IndexedDB; JWK fallback only if IDB fails ---- */
  let keysP = null;
  function idb(mode, fn) {
    return new Promise((res, rej) => {
      const open = indexedDB.open('chad-crew13', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('keys');
      open.onerror = () => rej(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('keys', mode), req = fn(tx.objectStore('keys'));
        tx.oncomplete = () => { res(req && req.result); open.result.close(); };
        tx.onerror = () => rej(tx.error);
      };
    });
  }
  function keys() {
    if (keysP) return keysP;
    keysP = (async () => {
      try {
        const got = await idb('readonly', s => s.get('device'));
        if (got && got.privateKey) return got;
        const pair = await crypto.subtle.generateKey(C.ALG, false, ['sign', 'verify']);
        await idb('readwrite', s => s.put({ privateKey: pair.privateKey, publicKey: pair.publicKey }, 'device'));
        return pair;
      } catch (err) {
        const saved = read(K.jwk, null);
        if (saved) return { privateKey: await crypto.subtle.importKey('jwk', saved.priv, C.ALG, false, ['sign']), publicKey: await crypto.subtle.importKey('jwk', saved.pub, C.ALG, true, ['verify']) };
        const pair = await crypto.subtle.generateKey(C.ALG, true, ['sign', 'verify']);
        write(K.jwk, { priv: await crypto.subtle.exportKey('jwk', pair.privateKey), pub: await crypto.subtle.exportKey('jwk', pair.publicKey) });
        return pair;
      }
    })();
    return keysP;
  }
  async function call(method, path, data, signal) {
    const body = data ? JSON.stringify(data) : '';
    const headers = Object.assign({ 'content-type': 'application/json' }, await C.sign(await keys(), method, path, body));
    const res = await fetch(ENDPOINT + path, { method, headers, signal, body: method === 'GET' ? undefined : body, cache: 'no-store' });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(out.error || 'http ' + res.status); e.status = res.status; throw e; }
    return out;
  }

  /* ---- results from my own journal -> outbox (state-based, idempotent) ---- */
  function computeMine(state) {
    const app = window.CHADApp, goals = app && app.goals ? key => app.targetsReady?.(state, key) === false ? { proteinGoal: 0 } : app.goals(key) : () => ({ proteinGoal: state.proteinGoal || 0 });
    mine = C.results(state, today(), goals);
    const me = read(K.me, null);
    if (!me) return;
    const pushed = read(K.pushed, {}), outbox = read(K.outbox, {});
    let changed = false;
    Object.keys(mine).forEach(day => {
      const r = mine[day], p = pushed[day] || { logged: false, proteinHit: false }, q = outbox[day];
      const target = q || p;
      if (target.logged === r.logged && target.proteinHit === r.proteinHit) return;
      if (!q && p.logged === r.logged && p.proteinHit === r.proteinHit) return;
      outbox[day] = { memberId: me.memberId, day, logged: r.logged, proteinHit: r.proteinHit, ver: Date.now() };
      changed = true;
    });
    if (changed) write(K.outbox, outbox);
  }
  async function flush() {
    if (!ENDPOINT) return;
    if (flushing) return flushing;
    const me = read(K.me, null);
    if (!me) return;
    flushing = (async () => {
      await null; // always settle after the assignment below
      try {
        if (me.status === 'approved') {
          const outbox = read(K.outbox, {}), rows = Object.values(outbox).filter(r => r.memberId === me.memberId);
          if (rows.length) {
            await call('POST', '/results', { rows }, AbortSignal.timeout(10000));
            const pushed = read(K.pushed, {}), now = read(K.outbox, {});
            rows.forEach(r => { pushed[r.day] = { logged: r.logged, proteinHit: r.proteinHit }; if (now[r.day] && now[r.day].ver === r.ver) delete now[r.day]; });
            write(K.pushed, pushed); write(K.outbox, now);
          }
        }
        const b = await call('GET', '/board', null, AbortSignal.timeout(10000));
        const was = me.status;
        if (b.me) { me.status = b.me.status; me.owner = b.me.owner; write(K.me, me); }
        lastBoard = b; write(K.board, b); write(K.synced, Date.now());
        if (was !== 'approved' && me.status === 'approved' && Object.keys(read(K.outbox, {})).length) setTimeout(flush, 0);
        online = true;
      } catch (err) { online = !!err.status; }
      finally { flushing = null; paint(); emit(); }
    })();
    return flushing;
  }

  /* ---- join + approve ---- */
  function enterCrew(memberId) {
    if (!ENDPOINT || memberId === 'm1') { join(memberId); return; }
    pinMember = memberId; pinError = ''; paint();
    document.getElementById('crew-pin')?.focus();
  }
  async function join(memberId, pin, quiet) {
    if (joining) return;
    joining = true;
    choosing = false;
    const me = { memberId, status: 'local' };
    try {
      if (ENDPOINT) {
        const claim = { memberId, ...(pin ? { pin } : {}) };
        if (memberId === 'm1' && ownerInvite) claim.ownerInvite = ownerInvite;
        const response = await call('POST', '/join', claim, AbortSignal.timeout(10000));
        me.status = response.device.status;
        me.owner = !!response.device.owner;
        ownerInvite = '';
        try { sessionStorage.removeItem(inviteKey); } catch (_) {}
      }
      write(K.me, me);
      pinMember = null; pinError = '';
    } catch (err) {
      online = !!err.status;
      if (pinMember) {
        pinError = err.message === 'wrong-pin' ? 'Wrong PIN. Try again.'
          : err.status === 429 ? 'Too many attempts. Try again in a minute.'
          : 'Couldn’t join. Check your connection and try again.';
        paint(); document.getElementById('crew-pin')?.focus();
      } else if (!quiet && !ownerProfile()) msg('Could not join Crew. Check your connection and try again.', true);
      return;
    } finally { joining = false; }
    computeMine(window.CHADApp ? CHADApp.state() : { entries: [] });
    paint();
    flush();
  }
  // Arjunsells (m1) never taps Join: this phone's local profile is the claim, made quietly in the background.
  // The server holds it as pending until the owner seat is confirmed, so no link, QR or PIN is ever needed.
  let autoTried = 0, autoJoining = null;
  const ownerProfile = () => window.CHADProfile13?.get()?.memberId === 'm1';
  function autoJoin() {
    if (autoJoining) return autoJoining;
    if (!ENDPOINT || joining || read(K.me, null)) return;
    if (!ownerProfile() || Date.now() - autoTried < 20000) return;
    autoTried = Date.now();
    autoJoining = join('m1', undefined, true).finally(() => { autoJoining = null; });
    return autoJoining;
  }
  async function refresh() {
    const joining = autoJoin();
    if (joining) await joining;
    return flush();
  }
  async function approve(deviceId, reject) {
    try { await call('POST', '/approve', { deviceId, reject: !!reject }); } catch (err) { msg('Could not approve. Try again.', true); }
    flush();
  }
  function msg(t, err) { if (window.CHADApp && CHADApp.message) CHADApp.message(t, err); }

  /* ---- UI ---- */
  const h = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  function ago(ts) {
    if (!ts) return '';
    const m = Math.round((Date.now() - ts) / 60000);
    return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago';
  }
  function boardRows() {
    const me = read(K.me, null), day = today();
    if (ENDPOINT && lastBoard && lastBoard.results && me && me.status === 'approved') {
      const rows = lastBoard.results.filter(r => r.memberId !== me.memberId);
      Object.keys(mine).forEach(d => rows.push(Object.assign({ memberId: me.memberId, day: d }, mine[d]))); // my latest, even before sync
      return C.board(lastBoard.members.filter(m => m.joined !== false), rows, day);
    }
    const prof = window.CHADProfile13?.get();   // the local profile names this phone before it joins
    const self = { id: me ? me.memberId : (prof ? prof.memberId : 'me'), name: me ? memberName(me.memberId) : (prof ? window.CHADProfile13.name(prof.memberId) : 'You') };
    return C.board([self], Object.keys(mine).map(d => Object.assign({ memberId: self.id, day: d }, mine[d])), day);
  }
  function paint() {
    const page = document.getElementById('crew-page');
    if (!page) return;
    const me = read(K.me, null), mirror = document.getElementById('mirror13');
    const isOwner = ownerProfile() || me?.memberId === 'm1';
    const wrap = h('div', 'cw');
    const daily = mine[today()];
    const todayPoints = Number(!!daily?.logged) + Number(!!daily?.proteinHit);
    wrap.append(h('p', 'cw-week', C.weekLabel(today())), h('p', 'cw-today', todayPoints + ' / 2 points today'));
    const list = h('ol', 'cw-board');
    list.setAttribute('aria-label', 'Standings this week');
    boardRows().forEach(r => {
      const li = h('li', 'cw-row' + (me && r.memberId === me.memberId ? ' is-me' : ''));
      const rank = h('span', 'cw-rank', (r.tied ? '=' : '') + r.rank);
      rank.setAttribute('aria-label', (r.tied ? 'Tied ' : 'Rank ') + r.rank);
      const who = h('span', 'cw-who');
      who.append(h('span', 'cw-name', r.name), h('span', 'cw-streak', r.streak ? r.streak + (r.streak === 1 ? ' day' : ' days') + ' logged in a row' : 'Nothing logged yet'));
      const pts = h('span', 'cw-pts', String(r.points));
      pts.setAttribute('aria-label', r.points + ' points');
      li.append(rank, who, pts);
      list.append(li);
    });
    wrap.append(list);
    wrap.append(h('p', 'cw-rule', '1 pt for logging food · 1 pt for hitting protein'));

    if (lastBoard && lastBoard.pending && lastBoard.pending.length && me && me.owner) {
      const sec = h('div', 'cw-pending');
      sec.append(h('p', 'cw-label', 'Waiting for you'));
      lastBoard.pending.forEach(p => {
        const row = h('div', 'cw-prow');
        row.append(h('span', 'cw-pname', memberName(p.memberId) + ' wants to join'));
        const ok = h('button', 'cw-approve', 'Approve'); ok.type = 'button'; ok.dataset.device = p.deviceId;
        ok.addEventListener('click', () => approve(p.deviceId));
        const no = h('button', 'cw-link', 'Not them'); no.type = 'button'; no.dataset.reject = p.deviceId;
        no.addEventListener('click', () => approve(p.deviceId, true));
        row.append(no, ok);
        sec.append(row);
      });
      wrap.append(sec);
    }

    if (pinMember && !isOwner) {
      const form = h('form', 'cw-pin');
      const label = h('label', 'cw-label', 'Crew PIN'); label.htmlFor = 'crew-pin';
      const input = h('input', 'ch-input');
      input.id = 'crew-pin'; input.type = 'password'; input.inputMode = 'numeric';
      input.autocomplete = 'off'; input.pattern = '[0-9]{6}'; input.maxLength = 6; input.required = true;
      const submit = h('button', 'cw-join', 'Open scoreboard'); submit.type = 'submit';
      const back = h('button', 'cw-link', 'Back'); back.type = 'button';
      back.addEventListener('click', () => { pinMember = null; pinError = ''; paint(); });
      form.append(label, input, submit, back);
      if (pinError) { const status = h('p', 'cw-status', pinError); status.setAttribute('role', 'alert'); form.append(status); }
      form.addEventListener('submit', event => { event.preventDefault(); if (!joining) join(pinMember, input.value); });
      wrap.append(form);
    } else if (!me || (ENDPOINT && me.status === 'local')) {
      if (isOwner) {
        autoJoin();   // no button: this phone joins by itself
      } else if (choosing) {
        const pick = h('div', 'cw-pick');
        pick.append(h('p', 'cw-label', 'Who are you?'));
        C.MEMBERS.filter(m => !m.slot).forEach(m => {
          const b = h('button', 'cw-who-btn', m.name); b.type = 'button'; b.dataset.member = m.id;
          b.addEventListener('click', () => enterCrew(m.id));
          pick.append(b);
        });
        const cancel = h('button', 'cw-link', 'Not now'); cancel.type = 'button';
        cancel.addEventListener('click', () => { choosing = false; paint(); });
        pick.append(cancel);
        wrap.append(pick);
      } else {
        const b = h('button', 'cw-join', 'Join Crew'); b.type = 'button';
        // v13 onboarding: this phone's local profile (picked once) is the claim. It grants nothing until approved.
        b.addEventListener('click', () => { const prof = window.CHADProfile13?.get(); if (prof) enterCrew(prof.memberId); else { choosing = true; paint(); } });
        wrap.append(b);
      }
    }
    if (!pinMember && me?.status === 'pending' && !isOwner) {
      const b = h('button', 'cw-join', 'Enter Crew PIN'); b.type = 'button';
      b.addEventListener('click', () => enterCrew(me.memberId));
      wrap.append(b);
    }
    let status = '';
    if (!ENDPOINT) status = 'Crew sync not switched on yet';
    else if (me?.status === 'pending') status = isOwner ? 'Setting up Crew…' : 'Waiting for Arjunsells to approve';
    else if (!me && isOwner) status = online ? 'Setting up Crew…' : 'Offline · will join';
    else if (me && me.status === 'rejected') status = 'Not approved for this Crew';
    else if (me && !online) status = 'Offline · will sync';
    else if (me) status = read(K.synced, 0) ? 'Synced ' + ago(read(K.synced, 0)) : 'Syncing…';
    if (status) wrap.append(h('p', 'cw-sync', status));
    page.replaceChildren(wrap, mirror || Object.assign(h('div'), { id: 'mirror13' }));
  }
  function emit() { listeners.forEach(cb => { try { cb(lastBoard); } catch (e) { console.error(e); } }); }

  document.addEventListener('chad:render', ev => {
    try { computeMine((ev.detail && ev.detail.state) || { entries: [] }); } catch (err) { console.error(err); }
    if (!document.getElementById('crew')?.hidden) paint();
    refresh(); // fire-and-forget; never blocks logging
  });
  document.addEventListener('chad:view', ev => { if (ev.detail?.id === 'crew') { paint(); refresh(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  window.addEventListener('online', () => { autoTried = 0; refresh(); });
  window.addEventListener('offline', () => { online = false; paint(); });
  setInterval(() => { if (!document.hidden) refresh(); }, 60000);

  window.CHADCrew13 = {
    me() { const m = read(K.me, null); return m ? { memberId: m.memberId, name: memberName(m.memberId), status: m.status } : null; },
    hosted: !!ENDPOINT,
    async estimate(input) {
      try {
        const response = await fetch(ENDPOINT + '/food-scan', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(input),
          credentials: 'omit',
          cache: 'no-store',
          signal: AbortSignal.timeout(45000)
        });
        if (response.ok) return await response.json();
        const kind = response.status === 429 ? 'limit' : response.status === 413 ? 'large' : 'failed';
        throw Object.assign(new Error('Food estimate unavailable'), { kind });
      } catch (err) {
        throw Object.assign(err, { kind: err.kind || (err.name === 'TimeoutError' ? 'timeout' : 'network') });
      }
    },
    async putPhoto(day, photo) {
      if (!ENDPOINT || !read(K.me, null)) return false;
      if (!['entered', 'withdrawn'].includes(photo.status)) return false;   // skip/none stay on this phone
      try { await call('POST', '/photo', { day, status: photo.status, score: photo.score, method: photo.method, category: photo.category, ver: Date.now() }); flush(); return true; } catch (err) { return false; }
    },
    board() { return lastBoard ? Object.assign({}, lastBoard, { rows: boardRows() }) : { rows: boardRows() }; },
    // Coach (v13b): the ONLY coach network call. Signed like every Crew request; sends exactly {messages} (text turns the
    // member chose to send after opting in) and nothing from the journal. Resolves {reply}; rejects with err.code in
    // off | setting-up | not-joined | not-approved | bad-request | offline | not-deployed | not-allowed | busy | server | empty.
    async coach(messages) {
      const fail = (code, status) => { const e = new Error(code); e.code = code; if (status) e.status = status; return e; };
      if (!ENDPOINT) throw fail('off');
      let m = read(K.me, null);
      if (m?.status !== 'approved') {
        await refresh();
        m = read(K.me, null);
      }
      const owner = ownerProfile() || m?.memberId === 'm1';
      if (m?.status !== 'approved') throw fail(owner ? 'setting-up' : m ? 'not-approved' : 'not-joined');
      if (!Array.isArray(messages)) throw fail('bad-request');
      let clean = messages.slice(-12).map(x => ({ role: x && x.role === 'assistant' ? 'assistant' : 'user', content: String((x && x.content) || '').trim().slice(0, 2000) })).filter(x => x.content);
      while (clean.length > 1 && clean.reduce((n, x) => n + x.content.length, 0) > 6000) clean = clean.slice(1);
      if (!clean.length || clean[clean.length - 1].role !== 'user') throw fail('bad-request');
      if (navigator.onLine === false) throw fail('offline');
      let out;
      try { out = await call('POST', '/coach', { messages: clean }); }
      catch (e) {
        if (e.status === 401 || e.status === 403) throw fail(owner ? 'setting-up' : 'not-allowed', e.status);
        throw fail(e.status === 404 ? 'not-deployed' : e.status === 429 ? 'busy' : e.status ? 'server' : 'offline', e.status);
      }
      const reply = out && typeof out.reply === 'string' ? out.reply.trim().slice(0, 4000) : '';
      if (!reply) throw fail('empty');
      return { reply };
    },
    on(cb) { if (typeof cb === 'function') listeners.push(cb); },
    refresh, flush, paint, _keys: keys
  };
})();
