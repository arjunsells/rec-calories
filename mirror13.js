'use strict';
// CHAD v13: mirror13.js. Daily Mirror challenge.
// The photo stays on this phone (IndexedDB 'chad-mirror13', store 'photos', key = Darwin day).
// Only {status, score, method, category} may sync through CHADCrew13.putPhoto. Never the image.
// Mirror is secondary to the standings: its buttons stay quiet (no yellow), so Crew keeps one primary action.
// Shot score 'craft-1': light, contrast, sharpness, colour on a 256 px downscale, 0-25 each. Not AI.
(function () {
  const METHOD = 'craft-1', DB = 'chad-mirror13', STORE = 'photos', ME_FALLBACK = 'm1';
  const NAMES = { m1: 'Arjunsells', m2: 'Dream', m3: 'Steinbeezy', m4: 'Friend' };
  const CATS = { light: 'best light', sharpness: 'sharpest shot', contrast: 'boldest contrast', colour: 'best colour' };
  const ORDER = ['light', 'sharpness', 'contrast', 'colour'];          // tie order for the top part
  const JOKES = {
    light: [
      '{n} wins for lighting the mirror like a film set.',
      '{n} found the one good bulb in the building.',
      '{n} wins. That light belongs in a gallery.',
      '{n} got golden hour indoors somehow.',
      '{n} wins for making the bathroom look like a studio.',
      '{n} lit this shot better than most music videos.',
      '{n} wins. The mirror finally saw some sun.',
      '{n} took the light and did not give it back.'
    ],
    sharpness: [
      '{n} wins for a shot sharp enough to cut toast.',
      '{n} held the phone stiller than a statue.',
      '{n} wins. Every pixel turned up on time.',
      '{n} took the crispest shot in the crew.',
      '{n} wins for zero blur and full commitment.',
      '{n} made the camera focus like it meant it.',
      '{n} wins. You could read the fine print in this one.',
      '{n} took a shot so sharp the mirror flinched.'
    ],
    contrast: [
      '{n} wins for making leg day look like an album cover.',
      '{n} brought the drama. Deep shadows, big energy.',
      '{n} wins with a shot straight off a movie poster.',
      '{n} turned the mirror into a noir thriller.',
      '{n} wins for the boldest frame of the day.',
      '{n} made black and white look loud.',
      '{n} wins. That shot has a soundtrack.',
      '{n} took a shot with more punch than the workout.'
    ],
    colour: [
      '{n} wins for the most colourful frame in the crew.',
      '{n} brought the whole paint box today.',
      '{n} wins. That shot is louder than the gym playlist.',
      '{n} made the mirror look like a festival poster.',
      '{n} wins for colour that pops off the screen.',
      '{n} took the shot the rainbow wanted.',
      '{n} wins. Somebody call a fashion magazine.',
      '{n} made beige walls jealous today.'
    ]
  };

  // ---------- small helpers ----------
  const dayKey = () => {
    try { if (window.CHADQuest && CHADQuest.dayKey) return CHADQuest.dayKey(); } catch (e) {}
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Darwin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); } catch (e) {}
    return new Date().toISOString().slice(0, 10);
  };
  const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const crew = () => window.CHADCrew13 || null;
  function board() { try { const c = crew(); return (c && typeof c.board === 'function' && c.board()) || {}; } catch (e) { return {}; } }
  const nameOf = id => { try { const m = (board().members || []).find(x => x && x.id === id); if (m && m.name) return m.name; } catch (e) {} return NAMES[id] || 'Crew'; };
  const meId = () => {
    try {
      const c = crew();
      if (c) {
      const pick = m => m && (typeof m === 'string' ? m : m.memberId || m.id);
      const m = typeof c.me === 'function' ? c.me() : c.me; if (pick(m)) return pick(m);
      const b = board(); if (pick(b.me)) return pick(b.me);
      }
    } catch (e) {}
    try { const p = JSON.parse(localStorage.getItem('chad.profile13') || 'null'); if (p && /^m[1-4]$/.test(p.memberId)) return p.memberId; } catch (e) {}
    return ME_FALLBACK;
  };

  // ---------- Shot score craft-1 (identical everywhere) ----------
  // Input: ImageData-like {width,height,data}. Output: {score, parts:{light,contrast,sharpness,colour}, category, method}.
  function scorePixels(img) {
    const w = img.width, h = img.height, d = img.data, n = w * h;
    const Y = new Float64Array(n);
    let sY = 0, sY2 = 0, clip = 0, sRG = 0, sRG2 = 0, sYB = 0, sYB2 = 0;
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const r = d[p], g = d[p + 1], b = d[p + 2];
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      Y[i] = y; sY += y; sY2 += y * y;
      if (y <= 4 || y >= 251) clip++;
      const rg = r - g, yb = 0.5 * (r + g) - b;
      sRG += rg; sRG2 += rg * rg; sYB += yb; sYB2 += yb * yb;
    }
    const mY = sY / n, sdY = Math.sqrt(Math.max(0, sY2 / n - mY * mY));
    const light = 25 * Math.max(0, 1 - Math.abs(mY - 120) / 120) * (1 - Math.min(1, (clip / n) * 2));
    const contrast = 25 * Math.min(1, sdY / 64);
    let sL = 0, sL2 = 0, m = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, l = Y[i - 1] + Y[i + 1] + Y[i - w] + Y[i + w] - 4 * Y[i];
      sL += l; sL2 += l * l; m++;
    }
    const lv = m ? Math.max(0, sL2 / m - (sL / m) * (sL / m)) : 0;
    const sharpness = 25 * Math.min(1, Math.log10(1 + lv) / 3.3);
    const mRG = sRG / n, mYB = sYB / n;
    const sdRG = Math.sqrt(Math.max(0, sRG2 / n - mRG * mRG)), sdYB = Math.sqrt(Math.max(0, sYB2 / n - mYB * mYB));
    const C = Math.sqrt(sdRG * sdRG + sdYB * sdYB) + 0.3 * Math.sqrt(mRG * mRG + mYB * mYB);
    const colour = 25 * Math.min(1, C / 100);
    const parts = { light: Math.round(light), contrast: Math.round(contrast), sharpness: Math.round(sharpness), colour: Math.round(colour) };
    const score = parts.light + parts.contrast + parts.sharpness + parts.colour;
    let category = ORDER[0]; for (const k of ORDER) if (parts[k] > parts[category]) category = k;
    return { score, parts, category, method: METHOD };
  }
  async function decode(file) {
    if (window.createImageBitmap) { try { return await createImageBitmap(file); } catch (e) {} }
    return new Promise((resolve, reject) => { const url = URL.createObjectURL(file), im = new Image(); im.onload = () => { URL.revokeObjectURL(url); resolve(im); }; im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); }; im.src = url; });
  }
  async function scoreFile(file) {
    const src = await decode(file), sw = src.width || src.naturalWidth, sh = src.height || src.naturalHeight;
    if (!sw || !sh) throw new Error('empty');
    const k = 256 / Math.max(sw, sh), w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, w, h); if (src.close) src.close();
    return scorePixels(g.getImageData(0, 0, w, h));
  }

  // ---------- IndexedDB (the photo stays here) ----------
  let dbp = null;
  const idb = () => dbp || (dbp = new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error('no idb'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
    r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
  }));
  const tx = (mode, fn) => idb().then(db => new Promise((resolve, reject) => { const t = db.transaction(STORE, mode), q = fn(t.objectStore(STORE)); t.oncomplete = () => resolve(q && q.result); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error); }));
  const idbGet = day => tx('readonly', s => s.get(day)).catch(() => null);
  const idbPut = (day, rec) => tx('readwrite', s => s.put(rec, day));
  const idbDel = day => tx('readwrite', s => s.delete(day)).catch(() => null);

  // ---------- state ----------
  const SKIP_KEY = 'chad-mirror13-skip';
  let mine = null, mineDay = null, thumbUrl = null, busy = false, err = '';
  const skipped = day => { try { return localStorage.getItem(SKIP_KEY) === day; } catch (e) { return false; } };
  const setSkip = day => { try { if (day) localStorage.setItem(SKIP_KEY, day); else localStorage.removeItem(SKIP_KEY); } catch (e) {} };
  function sync(day, payload) { try { const c = crew(); if (c && typeof c.putPhoto === 'function') c.putPhoto(day, payload); } catch (e) {} }
  async function load(force) {
    const day = dayKey();
    if (!force && mineDay === day) return;
    const rec = await idbGet(day);
    setMine(day, rec && rec.status === 'entered' ? rec : null);
  }
  function setMine(day, rec) {
    mineDay = day; mine = rec;
    if (thumbUrl) { URL.revokeObjectURL(thumbUrl); thumbUrl = null; }
    try { if (mine && (mine.bytes || mine.blob)) thumbUrl = URL.createObjectURL(mine.blob || new Blob([mine.bytes], { type: mine.type || 'image/jpeg' })); } catch (e) {}
  }
  function entries(day) {
    const me = meId(), out = [], ph = board().photos;
    const list = Array.isArray(ph) ? ph : ph && typeof ph === 'object' ? Object.keys(ph).map(k => Object.assign({ memberId: k }, ph[k])) : [];
    for (const p of list) {
      if (!p || (p.day || p.date) !== day || p.memberId === me) continue;
      if (p.status === 'entered' && typeof p.score === 'number' && isFinite(p.score) && (!p.method || p.method === METHOD)) out.push({ memberId: p.memberId, score: p.score, category: CATS[p.category] ? p.category : 'light' });
    }
    if (mine && mineDay === day) out.push({ memberId: me, score: mine.score, category: mine.category });
    return out;
  }
  function caption(memberId, day, category) {
    const list = JOKES[category] || JOKES.light;
    return list[hash(memberId + '|' + day + '|' + category) % list.length].replace('{n}', nameOf(memberId));
  }
  function result(day) {
    const list = entries(day);
    if (list.length < 2) return { waiting: true, list, winners: [] };
    const top = Math.max(...list.map(e => e.score)), winners = list.filter(e => e.score === top);
    const text = winners.length === 1 ? caption(winners[0].memberId, day, winners[0].category)
      : 'Joint winners: ' + winners.map(w => nameOf(w.memberId)).join(' and ') + '. Same score, same glory.';
    return { waiting: false, list, winners: winners.map(w => w.memberId), top, text, category: winners[0].category };
  }

  // ---------- actions ----------
  function toast(text, undo) { try { if (window.CHADUX && CHADUX.toast) CHADUX.toast(text, undo); } catch (e) {} }
  async function take(file) {
    if (!file || busy) return;
    busy = true; err = ''; render();
    const day = dayKey();
    try {
      const s = await scoreFile(file);
      const prev = await idbGet(day);
      // Stored as bytes, not a Blob: Safari private mode and some WebViews refuse Blobs in IndexedDB.
      const bytes = await file.arrayBuffer();
      const rec = { day, bytes, type: file.type || 'image/jpeg', score: s.score, parts: s.parts, category: s.category, method: METHOD, status: 'entered', at: new Date().toISOString() };
      let kept = true;
      try { await idbPut(day, rec); } catch (e) { kept = false; }
      setSkip(null);
      if (kept) await load(true); else { setMine(day, rec); err = 'Could not save the photo on this phone. It counts for now.'; }
      if (kept) try { await window.CHADCheckin13?.dropDay?.(day); } catch (e) { }   // one photo per day: no second copy in checkin13
      sync(day, { status: 'entered', score: s.score, method: METHOD, category: s.category });
      const again = prev && prev.status === 'entered';
      toast((again ? 'Shot replaced. Score ' : 'Shot entered. Score ') + s.score + '.', again ? () => restore(day, prev) : () => withdraw(true));
    } catch (e) { err = 'That photo would not open. Try another.'; console.warn('mirror13 take', e && (e.name + ' ' + e.message)); }
    busy = false; render();
  }
  async function restore(day, prev) {
    try { await idbPut(day, prev); await load(true); } catch (e) { setMine(day, prev); }
    sync(day, { status: 'entered', score: prev.score, method: METHOD, category: prev.category });
    render();
  }
  async function withdraw(quiet) {
    const day = dayKey(), prev = (await idbGet(day)) || (mineDay === day ? mine : null);
    await idbDel(day); await load(true); setMine(day, null);
    sync(day, { status: 'withdrawn', method: METHOD });
    if (!quiet && prev) toast('Shot withdrawn.', () => restore(day, prev));
    render();
  }
  function skip() {
    const day = dayKey(); setSkip(day); sync(day, { status: 'skipped', method: METHOD });
    toast('Skipped today.', () => { setSkip(null); sync(day, { status: 'none', method: METHOD }); render(); });
    render();
  }

  // ---------- view ----------
  const CSS = `
@font-face{font-family:"Bebas Neue";src:url("./fonts/BebasNeue-Regular.woff2") format("woff2");font-display:swap}
@font-face{font-family:"DM Sans";src:url("./fonts/DMSans.woff2") format("woff2");font-weight:100 1000;font-display:swap}
.mr13{--mr-y:#FCE424;--mr-on-y:#060606;font-family:"DM Sans",var(--ch-font,system-ui),sans-serif;color:var(--ch-text,#060606);padding:16px 0 4px;border-top:1px solid var(--ch-line,rgba(0,0,0,.08));margin-top:8px}
.mr13__head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin:0 0 8px}
.mr13__eyebrow{font:600 12px/16px "DM Sans",var(--ch-font,system-ui);letter-spacing:.06em;text-transform:uppercase;color:var(--ch-muted,#5C6270);margin:0}
.mr13__mine{font:600 13px/16px "DM Sans",var(--ch-font,system-ui);color:var(--ch-muted,#5C6270);font-variant-numeric:tabular-nums;white-space:nowrap}
.mr13__row{display:flex;align-items:center;gap:12px}
.mr13__thumb{flex:none;width:56px;height:56px;border-radius:13px;object-fit:cover;background:var(--ch-fill,rgba(0,0,0,.06))}
.mr13__num{flex:none;min-width:64px;font:400 44px/40px "Bebas Neue",Impact,sans-serif;font-variant-numeric:tabular-nums;text-align:right;letter-spacing:.01em}
.mr13__num small{display:block;margin-top:2px;font:600 11px/12px "DM Sans",var(--ch-font,system-ui);letter-spacing:.06em;text-transform:uppercase;color:var(--ch-muted,#5C6270);white-space:nowrap}
.mr13__line{flex:1;min-width:0;margin:0;font:500 15px/20px "DM Sans",var(--ch-font,system-ui);overflow-wrap:anywhere}
.mr13__acts{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:12px}
.mr13__btn{min-height:44px;min-width:44px;padding:0 16px;border-radius:13px;border:0;background:var(--ch-fill,rgba(0,0,0,.06));color:var(--ch-text,#060606);font:600 15px/20px "DM Sans",var(--ch-font,system-ui);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;-webkit-tap-highlight-color:transparent}
.mr13__btn--go{flex:1;min-height:48px;background:var(--ch-fill-2,rgba(0,0,0,.1))}
.mr13__btn--link{background:none;padding:0 12px;color:var(--ch-muted,#5C6270);text-decoration:underline;text-underline-offset:3px}
.mr13__btn:focus-visible{outline:3px solid var(--ch-text,#060606);outline-offset:2px}
.mr13__btn[disabled]{opacity:.5}
.mr13__file{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.mr13__note{margin:8px 0 0;font:400 13px/18px "DM Sans",var(--ch-font,system-ui);color:var(--ch-muted,#5C6270)}
.mr13__err{margin:8px 0 0;font:600 14px/18px "DM Sans",var(--ch-font,system-ui);color:var(--ch-over,#C2410C)}
@media (prefers-reduced-motion:no-preference){.mr13__btn{transition:transform .12s}.mr13__btn:active{transform:scale(.97)}}
`;
  function styles() { if (document.getElementById('mirror13-css')) return; const s = el('style'); s.id = 'mirror13-css'; s.textContent = CSS; document.head.append(s); }
  function host() {
    let h = document.getElementById('mirror13');
    if (!h) { const page = document.getElementById('crew-page'); if (!page) return null; h = el('div'); h.id = 'mirror13'; page.append(h); }
    return h;
  }
  let input = null;
  function picker() {
    if (input) return input;
    input = el('input', 'mr13__file'); input.type = 'file'; input.accept = 'image/*'; input.setAttribute('capture', 'user');
    input.setAttribute('aria-hidden', 'true'); input.tabIndex = -1; input.id = 'mirror13-file';
    input.addEventListener('change', () => { const f = input.files && input.files[0]; take(f).finally(() => { input.value = ''; }); });
    return input;
  }
  function render() {
    const h = host(); if (!h) return;
    styles();
    const day = dayKey(), r = result(day), entered = !!(mine && mineDay === day), skip0 = !entered && skipped(day);
    const box = el('section', 'mr13'); box.setAttribute('aria-label', 'Mirror challenge');
    const head = el('div', 'mr13__head');
    head.append(el('h3', 'mr13__eyebrow', 'Mirror · today'));
    if (entered && (r.waiting || !r.winners.includes(meId()))) head.append(el('span', 'mr13__mine', 'Your shot ' + mine.score));
    box.append(head);
    const row = el('div', 'mr13__row');
    if (entered && thumbUrl) { const im = el('img', 'mr13__thumb'); im.src = thumbUrl; im.alt = 'Your shot today'; row.append(im); }
    const line = el('p', 'mr13__line', r.waiting ? 'Waiting for a challenger' : r.text);
    line.dataset.mirror = r.waiting ? 'waiting' : 'winner';
    row.append(line);
    if (!r.waiting) { const num = el('div', 'mr13__num', String(r.top)); num.append(el('small', '', CATS[r.category] || '')); row.append(num); }
    box.append(row);
    const acts = el('div', 'mr13__acts'), f = picker(); acts.append(f);
    const btn = (label, cls, fn, act) => { const b = el('button', 'mr13__btn ' + cls, label); b.type = 'button'; b.dataset.mirrorAct = act; b.disabled = busy; b.addEventListener('click', fn); acts.append(b); };
    const pick = () => f.click();
    if (entered) { btn('Replace', '', pick, 'replace'); btn('Withdraw', 'mr13__btn--link', () => withdraw(false), 'withdraw'); }
    else { btn(busy ? 'Scoring…' : 'Take today’s shot', 'mr13__btn--go', pick, 'take'); if (!skip0) btn('Skip today', 'mr13__btn--link', skip, 'skip'); }
    box.append(acts);
    if (err) box.append(el('p', 'mr13__err', err));
    if (!entered && !skip0 && !busy) box.append(el('p', 'mr13__note', 'No shot from you yet today.'));
    box.append(el('p', 'mr13__note', 'Shot score · light, sharpness, colour. Measured on your phone.'));
    h.replaceChildren(box);
  }
  async function refresh() { try { await load(); } catch (e) {} render(); }

  document.addEventListener('chad:view', e => { if (e.detail && e.detail.id === 'crew') refresh(); });
  document.addEventListener('chad:render', () => { if (document.getElementById('crew-page')) refresh(); });
  document.addEventListener('chad:crew', () => render());            // optional: crew13 may fire this after a board update
  let hooked = false;
  const hook = () => { if (hooked) return; const c = crew(); if (c && typeof c.on === 'function') { hooked = true; try { c.on(() => render()); } catch (e) {} } };
  document.addEventListener('chad:view', hook); document.addEventListener('chad:render', hook);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, { once: true }); else refresh();

  // Read-only: does this phone have an entered Mirror shot for that day? Resolves to a boolean (checkin13 uses it).
  const hasShot = day => idbGet(day).then(r => !!(r && r.status === 'entered'), () => false);
  window.CHADMirror13 = { METHOD, day: dayKey, hasShot, scorePixels, scoreFile, caption, result: () => result(dayKey()), refresh, render, withdraw: () => withdraw(false), skip, take, categories: CATS };
})();
