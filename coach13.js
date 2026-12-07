'use strict';
// CHAD v13b · coach13.js: the Coach. A chat sheet per member.
// 1) LOCAL FIRST (never networked): the member's words are parsed on this phone into intents and run with the real app
//    operations (CHADApp.change / setGoals / setFields), validated, with one result line and an Undo bound to that change.
//    Food is matched only against foods this phone knows (Saved, go-tos, favourites, recent journal names, the builder
//    list). Unclear amount or date -> one short question with tap options. Unknown food -> ask for kcal + protein, or
//    open Ask AI. Nothing is logged that was not said. Removing, dropping and editing ask first. Targets change only on
//    an explicit "Apply targets" tap.
// 2) ONLINE (available to approved Crew devices): anything else goes to window.CHADCrew13.coach(), the signed Crew request,
//    with at most 6 text turns of the online part of this chat. No journal data is ever attached automatically; the
//    "Add my numbers" chip only puts a short, editable summary into the composer. Replies use text-only formatting and
//    never trigger actions.
// Chat history lives on this phone only: localStorage 'chad.coach13.chat.<memberId>' (60 messages, text). Online preference:
// 'chad.coach13.ai.<memberId>'. Only the current profile's own keys are ever read. Never synced, never in a backup.
(function () {
  const A = () => window.CHADApp, Q = () => window.CHADQuest, TR = () => window.CHADTrain;
  const CAP = 60, ONLINE_TURNS = 6;
  const PRIVACY = 'Coach is included with Crew. Questions that need an online answer send your chat text to CHAD’s AI service. Your food log, weight and photos stay on this phone.';
  const LOCAL_ONLY = 'I can’t answer that on this phone. Here I can log food, change plans and targets, and answer from your own numbers. To ask anything else, turn on “Online answers” above.';
  const ERR = {
    off: 'Online answers aren’t switched on yet. Logging, plans and questions about your own data still work here.',
    join: 'Join Crew (and get approved) to use online answers.',
    setup: 'Coach online is setting up — try again in a minute',
    offline: 'You’re offline. I can still log food, change plans and answer from your own data.',
    busy: 'Busy, try again in a minute.',
    other: 'Could not get an answer. Try again.'
  };
  // Short chip labels keep the row to one or two lines; a tap sends the full question.
  const SUGGEST = [['Eat next?', 'What should I eat next?'], ['My week', 'How am I tracking this week?'], ['Gym today', 'What’s my gym session?']];

  /* ---------- small helpers ---------- */
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const button = (label, cls, fn) => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const r1 = n => Math.round(n * 10) / 10;
  const whole = n => (A()?.whole ? A().whole(n) : String(Math.round(n)));
  const one = n => r1(n).toLocaleString('en-AU', { maximumFractionDigits: 1 });
  const qty = n => (n === 0.5 ? '½' : n === 0.25 ? '¼' : one(n));
  const today = () => A().dayKey();
  const shift = (k, n) => Q().shift(k, n);
  const st = () => A().state();
  const validDay = k => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);
  const dayName = k => new Date(k + 'T12:00:00+09:30').toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Australia/Darwin' }).replace(/,/g, '');
  const dayText = k => { const t = today(); return k === t ? 'today' : k === shift(t, -1) ? 'yesterday' : k === shift(t, 1) ? 'tomorrow' : dayName(k); };
  const dayFull = k => dayText(k) + (dayText(k) === dayName(k) ? '' : ' (' + dayName(k) + ')');
  const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const nowMin = () => { const p = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Darwin', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()); return (+p.find(x => x.type === 'hour').value % 24) * 60 + +p.find(x => x.type === 'minute').value; };

  /* ---------- member + device-only storage ---------- */
  const memberNow = () => { const p = window.CHADProfile13?.get?.(); return p && /^m\d$/.test(p.memberId) ? p.memberId : 'local'; };
  const chatKey = id => 'chad.coach13.chat.' + id, aiKey = id => 'chad.coach13.ai.' + id;
  let who = null, msgs = [], saveFailed = false;
  const aiMem = {}, uis = new WeakMap();
  function loadChat(id) {
    try {
      const v = JSON.parse(localStorage.getItem(chatKey(id)) || '[]');
      return Array.isArray(v) ? v.filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text).slice(-CAP).map(m => {
        const text = id === 'm1' && m.role === 'assistant' && !m.net && m.text === ERR.join ? ERR.setup : m.text;
        return Object.assign({ role: m.role, text: text.slice(0, 4000), at: +m.at || 0 }, m.net ? { net: true } : {});
      }) : [];
    } catch { return []; }
  }
  function persist() {
    try { localStorage.setItem(chatKey(who), JSON.stringify(msgs.slice(-CAP))); saveFailed = false; }
    catch { if (!saveFailed) bar('Chat not saved on this phone: storage is full. Your food log is safe.'); saveFailed = true; }
  }
  const aiOn = () => { if (who in aiMem) return aiMem[who]; try { return localStorage.getItem(aiKey(who)) !== '0'; } catch { return false; } };
  function setAi(on) {
    try { localStorage.setItem(aiKey(who), on ? '1' : '0'); delete aiMem[who]; }
    catch { aiMem[who] = on; bar('Could not save this switch: storage is full. It holds until you close CHAD.'); }
  }
  function useMember() {
    const id = memberNow();
    if (id === who) return false;
    who = id; msgs = loadChat(id); pending = null; lastEntry = null; lastPlanned = null; busy = false;
    return true;
  }

  /* ---------- words ---------- */
  const NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const SHORT = { sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 };
  const STOP = new Set(('i im ive id just ate eat eaten eating had have has having drank drink drunk log logged add added please a an the some of for my me and at on in this that it its to was were is be ' +
    'today yesterday tonight tomorrow morning night last next arvo afternoon evening lunch dinner breakfast brekkie snack dessert supper ' +
    'g gm gram ml millilitre milliliter serving serve portion piece bit few little lot couple half quarter about around roughly ' +
    'one two three four five six seven eight nine ten another usual also too plus then x day ago before ' + DAYS.join(' ') + ' sun mon tue tues wed thu thur thurs fri sat').split(' '));
  const SOFT = new Set('boiled scrambled fried poached grilled cooked raw plain large small big medium fresh hard soft homemade hot cold whole quick lean extra'.split(' '));
  const VAGUE = /\b(some|a bit of|a few|few|a little|a lot of|lots of|a bowl of|bowl of|a plate of|plate of|a handful of|handful of|a cup of|cup of|a serve of|bunch of)\b/;
  const norm = s => String(s || '').replace(/½/g, ' 0.5 ').replace(/¼/g, ' 0.25 ').replace(/[‘’]/g, "'").toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  function stem(w) {
    w = w.replace(/'s$/, '').replace(/'/g, '');
    if (w.length > 4 && /(ch|sh|x|ss|o)es$/.test(w)) return w.slice(0, -2);
    if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (w.length > 3 && /[^s]s$/.test(w)) return w.slice(0, -1);
    return w;
  }
  const words = s => norm(s).split(/[^a-z0-9.']+/).map(w => w.replace(/^'+|'+$/g, '').replace(/\.+$/, '')).filter(Boolean);
  const tok = s => words(s).filter(w => !/^\d/.test(w)).map(stem).filter(w => w && !STOP.has(w));
  const DAYWORD = /\b(today|tomorrow|tonight|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/;

  /* ---------- when ---------- */
  // mode 'past' (logging, "what did I eat"), 'future' (plans), 'session' (gym: today counts). Returns {day, said} |
  // {ambiguous:[a,b]} | {error}.
  function whenIn(t, mode) {
    const k = today(), wd = Q().weekday(k);
    if (/\bday before yesterday\b/.test(t)) return { day: shift(k, -2), said: true };
    if (/\byesterday\b|\blast night\b/.test(t)) return { day: shift(k, -1), said: true };
    if (/\btomorrow\b/.test(t)) return { day: shift(k, 1), said: true };
    if (/\b(today|tonight|this (morning|arvo|afternoon|evening))\b/.test(t)) return { day: k, said: true };
    let m = t.match(/\b(?:(next|last|this|on|for|by|to)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?:'s)?\b/), target = m ? DAYS.indexOf(m[2]) : -1;
    if (!m) { m = t.match(/\b(next|last|this|on|for|by|to)\s+(sun|mon|tues?|wed|thur?s?|fri|sat)\b/); if (m) target = SHORT[m[2]]; }
    if (!m) return { day: k, said: false };
    const pre = m[1] || '';
    if (mode === 'past') {
      if (pre === 'next') return { error: 'future' };
      const back = (wd - target + 7) % 7;
      if (!back) return pre === 'last' ? { day: shift(k, -7), said: true } : pre === 'this' ? { day: k, said: true } : { ambiguous: [k, shift(k, -7)] };
      return { day: shift(k, -back), said: true };
    }
    if (pre === 'last') return { error: 'past' };
    const ahead = (target - wd + 7) % 7;
    if (!ahead) return pre === 'next' ? { day: shift(k, 7), said: true } : pre === 'this' || mode === 'session' ? { day: k, said: true } : { ambiguous: [k, shift(k, 7)] };
    return { day: shift(k, ahead), said: true };
  }
  const MEALS = { breakfast: 'Breakfast', brekkie: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', supper: 'Dinner', snack: 'Snacks', dessert: 'Snacks' };
  function mealIn(t) {
    const m = t.match(/\b(?:for|at|with|my)\s+(breakfast|brekkie|lunch|dinner|supper|snack|dessert)\b/);
    if (m) return MEALS[m[1]];
    return /\bthis morning\b/.test(t) ? 'Breakfast' : null;
  }

  /* ---------- foods this phone knows ---------- */
  const perUnit = text => { const m = String(text || '').toLowerCase().match(/(\d+(?:\.\d+)?)\s*(g|ml)\b/); return m && +m[1] > 0 ? { [m[2]]: +m[1] } : null; };
  const countOf = text => { const m = norm(text).match(/^\s*(\d+)\s+([a-z]+)/); return m ? { n: +m[1], noun: stem(m[2]), word: m[2] } : null; };
  const validFood = f => f && typeof f.name === 'string' && f.name.trim() && Number.isFinite(f.kcal) && f.kcal > 0 && Number.isFinite(f.p) && f.p >= 0;
  function catalogue(s) {
    const out = [], seen = new Set();
    const push = f => {
      f.c = Number.isFinite(f.c) ? f.c : 0; f.f = Number.isFinite(f.f) ? f.f : 0;
      if (!validFood(f) || !A().personalFood(f)) return;
      const key = f.name.trim().toLowerCase() + '|' + Math.round(f.kcal);
      if (seen.has(key)) return;
      seen.add(key); f.nameT = new Set(tok(f.name)); f.allT = new Set([...f.nameT, ...tok(f.words || '')]); out.push(f);
    };
    for (const f of Array.isArray(s.savedFoods12) ? s.savedFoods12 : []) if (f) push({ name: f.name, kcal: f.kcal, p: f.protein ?? f.p, c: f.carbs ?? f.c, f: f.fat ?? f.f, per: f.grams > 0 ? { g: f.grams } : perUnit(f.name), count: countOf(f.name), src: 'saved', rank: 0 });
    for (const i of A().gotoItems()) push({ name: i.name, kcal: i.kcal, p: i.p, c: i.c, f: i.f, meal: i.meal, goto: i.id, group: i.group, per: perUnit(i.name), count: countOf(i.name), src: 'goto', rank: 1 });
    for (const f of window.CHADFavourites || []) if (Array.isArray(f.macros)) push({ name: f.name, kcal: f.macros[0], p: f.macros[1], c: f.macros[2], f: f.macros[3], per: perUnit(f.portion), count: countOf(f.portion), src: 'fav', rank: 1 });
    const since = shift(today(), -60);
    const recent = s.entries.filter(e => e.day >= since && e.day <= today()).slice().sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : String(b.at || '').localeCompare(String(a.at || ''))));
    for (const e of recent) {
      const m = String(e.name).match(/^(\d+(?:\.\d+)?)\s*×\s*(.+)$/), n = m ? +m[1] : 1, name = m ? m[2] : e.name;
      if (!(n > 0)) continue;
      push({ name, kcal: r1(e.kcal / n), p: r1(e.protein / n), c: r1((e.carbs || 0) / n), f: r1((e.fat || 0) / n), meal: e.meal, per: n === 1 ? perUnit(e.portion) : null, count: countOf(e.portion || name), src: 'recent', rank: 2 });
    }
    for (const f of window.CHADBuilder?.FOODS || []) {
      if (!Array.isArray(f.per)) continue;
      if (f.unit === 'g') { const g = +f.one || 100, k = g / 100; push({ name: f.name, words: f.words, kcal: r1(f.per[0] * k), p: r1(f.per[1] * k), c: r1(f.per[2] * k), f: r1(f.per[3] * k), per: { g }, src: 'builder', rank: 3 }); }
      else push({ name: f.name, words: f.words, kcal: f.per[0], p: f.per[1], c: f.per[2], f: f.per[3], count: countOf(f.one), src: 'builder', rank: 3 });
    }
    return out;
  }
  // Every "must" word (descriptive ones like "boiled" may be missing) has to be in a food's name or keywords: no guesses.
  function matchFoods(tokens, cat) {
    const q = tokens.filter(t => !STOP.has(t));
    if (!q.length) return [];
    let must = q.filter(t => !SOFT.has(t)); if (!must.length) must = q;
    const hits = [];
    for (const f of cat) {
      if (!must.every(t => f.allT.has(t))) continue;
      const inName = q.filter(t => f.nameT.has(t)).length;
      hits.push({ f, inName, extra: f.nameT.size - inName });
    }
    if (!hits.length) return [];
    hits.sort((a, b) => b.inName - a.inName || a.extra - b.extra || a.f.rank - b.f.rank);
    const best = hits[0], distinct = [];
    for (const h of hits) if (h.inName === best.inName && h.extra === best.extra && h.f.rank === best.f.rank && !distinct.some(d => d.f.name.toLowerCase() === h.f.name.toLowerCase())) distinct.push(h);
    return distinct.length > 1 ? distinct.slice(0, 4).map(h => h.f) : [best.f];
  }

  /* ---------- amounts ---------- */
  // Times ("at 3pm", "7:30"), dates ("the 5th") and spans ("2 days ago") are not amounts.
  const NOT_AMOUNT = /\b(?:at|by)\s+\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?\b(?!\s*(?:g|gm|gms|grams?|ml|mls|millilit\w*|x)\b)|\b\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)\b|\b\d{1,2}:\d{2}\b|\b\d+(?:st|nd|rd|th)\b|\b\d+\s*(?:days?|weeks?|wks?|hours?|hrs?|mins?|minutes?)\b/g;
  function amountIn(t) {
    t = String(t).replace(NOT_AMOUNT, ' ');
    let m =t.match(/(\d+(?:\.\d+)?)\s*(g|gm|gms|grams?|ml|mls|millilit(?:re|er)s?)\b/);
    if (m) return { kind: /^m/.test(m[2]) ? 'ml' : 'g', n: +m[1] };
    if (/\bhalf\b/.test(t)) return { kind: 'count', n: 0.5 };
    m = t.match(/(?:^|[^\d.])(\d+(?:\.\d+)?)(?![\d.])/);
    if (m && +m[1] > 0) return { kind: 'count', n: +m[1] };
    m = t.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/);
    if (m) return { kind: 'count', n: NUMW[m[1]] };
    if (/\b(a )?couple( of)?\b/.test(t)) return { kind: 'count', n: 2 };
    if (VAGUE.test(t)) return { kind: 'vague' };
    if (/\b(a|an|another|the|my)\b/.test(t)) return { kind: 'count', n: 1 };
    return { kind: 'none' };
  }
  function servings(food, amt, tokens) {
    if (amt.kind === 'g' || amt.kind === 'ml') {
      const per = food.per && food.per[amt.kind];
      return per ? { sv: amt.n / per, portion: one(amt.n) + ' ' + amt.kind } : { need: 'unit' };
    }
    if (amt.kind === 'count') {
      if (food.count && tokens.includes(food.count.noun)) return { sv: amt.n / food.count.n, portion: qty(amt.n) + ' ' + (amt.n === 1 ? food.count.noun : food.count.word) };
      return { sv: amt.n, portion: amt.n === 1 ? '1 serving' : qty(amt.n) + ' servings' };
    }
    return { need: 'amount' };
  }
  const svName = (name, sv) => (sv === 1 ? name : qty(Math.round(sv * 100) / 100) + ' × ' + name).slice(0, 80);
  function entryFor(food, sv, portion, day, meal) {
    const kcal = Math.round(food.kcal * sv), p = r1(food.p * sv);
    if (!(sv > 0) || !(kcal >= 1) || kcal > 50000 || p > 5000) return null;
    const e = { id: 'coach-' + A().newId(), day, name: svName(food.name, sv), kcal, protein: p, carbs: r1(food.c * sv), fat: r1(food.f * sv), at: new Date().toISOString(), meal: meal || food.meal || A().defaultMeal(), source: 'coach', portion };
    if (food.goto && sv === 1) {
      const s = st(), items = A().gotoItems(), taken = id => s.entries.some(x => x.day === day && x.goto === id);
      if (!taken(food.goto) && !(food.group && items.some(o => o.group === food.group && taken(o.id)))) e.goto = food.goto;
    }
    return e;
  }

  /* ---------- today's numbers ---------- */
  function numbers(key = today()) {
    const s = st(), t = A().totals(s.entries.filter(e => e.day === key)), g = A().goals(key);
    return { t, g, pLeft: Math.max(0, g.proteinGoal - t.protein), kLeft: g.target - t.kcal };
  }
  function todayLine() {
    if (!A().targetsReady()) return 'Set your macros on Today to see what’s left.';
    const n = numbers();
    return 'Today: ' + (n.pLeft <= 0.5 ? 'protein hit' : whole(n.pLeft) + ' g protein left') + ' · ' + whole(Math.abs(n.kLeft)) + ' kcal ' + (n.kLeft >= 0 ? 'left' : 'over') + '.';
  }

  /* ---------- the chat ---------- */
  let dlg = null, logBox = null, input = null, aiSwitch = null, chipsBox = null, barBox = null, whoBox = null, opener = null, barTimer = 0;
  let pending = null, lastEntry = null, lastPlanned = null, busy = false;
  function add(role, text, opts = {}) {
    const m = { role, text: String(text).slice(0, 4000), at: Date.now() };
    if (opts.net) m.net = true;
    msgs.push(m);
    if (msgs.length > CAP) msgs = msgs.slice(-CAP);
    if (opts.ui) uis.set(m, opts.ui);
    persist();
    if (dlg && dlg.open) { logBox.querySelector('.c13__empty')?.remove(); logBox.append(msgNode(m)); while (logBox.children.length > CAP + 2) logBox.firstElementChild.remove(); scrollEnd(); }
    return m;
  }
  const say = (text, ui) => add('assistant', text, ui ? { ui } : {});
  function replyContent(text) {
    const content = el('div', 'c13__text');
    let list = null;
    for (const rawLine of text.split('\n')) {
      const line = rawLine.trim();
      const bullet = line.match(/^([-*•]|\d+[.)])\s+(.+)/);
      if (bullet) {
        const tag = /^\d/.test(bullet[1]) ? 'OL' : 'UL';
        if (list?.tagName !== tag) {
          list = el(tag.toLowerCase());
          content.append(list);
        }
        list.append(el('li', '', bullet[2].replace(/\*\*(.*?)\*\*/g, '$1')));
        continue;
      }
      list = null;
      const title = line.match(/^(?:#{1,6}\s+(.+)|\*\*(.+)\*\*)$/);
      if (title) content.append(el('strong', 'c13__section', title[1] || title[2]));
      else if (line) content.append(el('p', '', line.replace(/\*\*(.*?)\*\*/g, '$1')));
    }
    return content;
  }
  function msgNode(m) {
    const box = el('div', 'c13__msg ' + (m.role === 'user' ? 'c13__msg--me' : 'c13__msg--coach'));
    box.dataset.role = m.role;
    if (m.net) box.dataset.net = '';
    box.append(m.role === 'assistant' ? replyContent(m.text) : el('p', 'c13__text', m.text));
    if (m.role === 'assistant' && (m.net || m.text.includes('\n'))) {
      box.append(button('Save as PDF', 'c13__export', () => {
        if (!window.CHADCoachPrint.open(m.text)) bar('Could not open the PDF preview. Try again.');
      }));
    }
    const ui = uis.get(m);
    if (ui) { const row = el('div', 'c13__acts'); row.append(...ui(row)); if (row.childNodes.length) box.append(row); }
    return box;
  }
  function scrollEnd() { requestAnimationFrame(() => { if (logBox) logBox.scrollTop = logBox.scrollHeight; }); }
  function paintLog() {
    if (!logBox) return;
    const nodes = msgs.map(msgNode);
    if (!msgs.length) {
      const hi = el('div', 'c13__empty');
      hi.append(el('p', 'c13__empty-t', 'Tell me what you ate, plan a meal or ask about your numbers.'), el('p', 'c13__empty-s', 'Like “2 eggs and a shake”, “plan a shake for tomorrow” or “set protein to 200”.'));
      nodes.push(hi);
    }
    logBox.replaceChildren(...nodes);
    scrollEnd();
  }
  // One action's Undo (then Redo), bound through CHADApp.change's toaster. The bottom toast shows it as well.
  function action() {
    const a = { fn: null, label: 'Undo', btn: null };
    a.toaster = (label, fn, opts = {}) => {
      a.fn = fn; a.label = opts.action || 'Undo';
      if (a.btn) { a.btn.textContent = a.label; a.btn.dataset.act = a.label.toLowerCase(); }
      try { window.CHADUX?.toast(label, fn, opts); } catch (e) { /* the chat button still works */ }
    };
    a.ui = () => {
      const b = button(a.label, 'c13__act', () => {
        if (!a.fn) return;
        const was = a.label, fn = a.fn;
        fn();
        // A refused Undo/Redo (too late, or storage full) does not re-bind the toaster: say so, never claim it worked.
        if (a.fn === fn) { say('Nothing changed: that can\'t be ' + (was === 'Undo' ? 'undone' : 'redone') + ' here now.'); return; }
        say((was === 'Undo' ? 'Undone. ' : 'Done again. ') + todayLine());
      });
      b.dataset.act = a.label.toLowerCase(); a.btn = b;
      return [b];
    };
    return a;
  }
  // Tap options, used once: then the row goes quiet.
  function choices(list) {
    return row => list.map(([label, fn, cls]) => button(label, 'c13__opt' + (cls ? ' ' + cls : ''), () => {
      if (row.dataset.used !== undefined) return;
      row.dataset.used = ''; row.querySelectorAll('button,input').forEach(b => { b.disabled = true; });
      pending = null;
      fn();
    }));
  }
  const fail = () => say('Could not save. Storage may be full. Nothing was changed.');

  /* ---------- 1) logging food ---------- */
  const LOG_RE = /\b(ate|eaten|had|drank|log|logged|finished)\b/;
  // Questions start with these words. "can I" only: "can you remove …" is still a command.
  const ASKS = /^\s*(did|do|does|have|has|should|could|would|can i|is|are|was|were|what|how|why|when|which)\b/;
  // Day words the coach can't place: ask instead of using today.
  const VAGUE_DAY = /\b(\d+|a|one|two|three|four|five|six|seven)\s+(days?|weeks?)\s+ago\b|\b\d{1,2}(st|nd|rd|th)\b|\b(next|last) week\b/;
  const WHICH_DAY = 'Which day? Say “yesterday” or a weekday like “Saturday”.';
  function logIntent(t) {
    const usual = t.match(/\b(?:my\s+)?usual\s+(breakfast|brekkie|lunch|dinner|supper|snack|dessert)\b/);
    const lead = /^\s*(\d+(?:\.\d+)?\s*(g|ml|grams?)?|a|an|one|two|three|half)\b/.test(t) && !/\?\s*$/.test(t);
    if (!usual && !LOG_RE.test(t) && !lead) return false;
    // A question ("did I log my eggs?", "should I have had a shake?") never logs. A bare leading "had" is a log command.
    if (!usual && (/\?\s*$/.test(t) || ASKS.test(t))) return false;
    if (VAGUE_DAY.test(t)) { say(WHICH_DAY); return true; }
    if (/\btomorrow\b|\bnext (sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.test(t)) { say('That day hasn’t happened yet. Say “plan … for” that day to plan it.'); return true; }
    const when = whenIn(t, 'past'), meal = mealIn(t);
    if (usual) {
      const food = usualFood(MEALS[usual[1]]);
      if (!food) { say('I don’t know your usual ' + usual[1] + ' yet. Tell me what it was.'); return true; }
      return flow({ when, meal: meal || MEALS[usual[1]], parts: [{ text: 'my ' + norm(food.name), food, amt: { kind: 'count', n: 1 } }] });
    }
    const body = t.replace(/^.*?\b(ate|eaten|had|drank|log|logged|finished)\b/, ' ')
      .replace(/\b(day before yesterday|yesterday|last night|today|tonight|this (morning|arvo|afternoon|evening)|((on|last|this)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday))\b/g, ' ')
      .replace(/\b(for|at|with)\s+(breakfast|brekkie|lunch|dinner|supper|snack|dessert)\b/g, ' ')
      .replace(/[?!.]+\s*$/, '');
    const parts = body.split(/\s*(?:,|\+|&|\band\b|\bplus\b|\bthen\b)\s*/).map(x => x.trim()).filter(x => tok(x).length);
    if (!parts.length) { say('What did you eat? Say it like “2 eggs and a shake”.'); return true; }
    return flow({ when, meal, parts: parts.map(p => ({ text: p })) });
  }
  function usualFood(meal) {
    const s = st(), since = shift(today(), -28), counts = new Map(), cat = catalogue(s);
    for (const e of s.entries) if (e.meal === meal && e.day >= since && e.day < today()) { const k = e.name.trim(); counts.set(k, (counts.get(k) || 0) + 1); }
    const top = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= 2) { const f = cat.find(x => x.name === top[0]); if (f) return f; }
    return cat.find(x => x.src === 'goto' && x.meal === meal && !x.group) || cat.find(x => x.src === 'goto' && x.meal === meal) || null;
  }
  // A log flow: the date once, then each part (food, amount). A question pauses it; the answer continues it.
  function flow(f) {
    f.ready = f.ready || [];
    if (f.when.ambiguous) {
      const [a, b] = f.when.ambiguous;
      pending = { type: 'date', f, days: [a, b] };
      say('Which day?', choices([[cap(dayText(a)) + ' · ' + dayName(a), () => { f.when = { day: a, said: true }; flow(f); }], [dayName(b), () => { f.when = { day: b, said: true }; flow(f); }]]));
      return true;
    }
    const cat = catalogue(st());
    while (f.parts.length) {
      const part = f.parts[0], t = norm(part.text), tokens = words(t).map(stem);
      if (!part.food) {
        const hits = matchFoods(tok(t), cat);
        if (!hits.length) return askUnknown(f, part);
        if (hits.length > 1) {
          pending = { type: 'which', f, hits };
          say('Which ' + tok(t).join(' ') + '?', choices([...hits.map(h => [h.name, () => { part.food = h; flow(f); }]), ['Something else', () => askUnknown(f, part)]]));
          return true;
        }
        part.food = hits[0];
      }
      part.amt = part.amt || amountIn(t);
      const r = servings(part.food, part.amt, tokens);
      if (r.need) return askAmount(f, part, r.need === 'unit');
      const e = entryFor(part.food, r.sv, r.portion, f.when.day, f.meal);
      if (!e) { pending = null; say('Those numbers don’t look right for ' + part.food.name + '. Nothing was logged.'); return true; }
      f.ready.push(e); f.parts.shift();
    }
    commitLog(f.ready, f.when.day);
    return true;
  }
  function askAmount(f, part, unit) {
    const food = part.food, opts = [];
    if (food.per && (food.per.g || food.per.ml)) {
      const u = food.per.g ? 'g' : 'ml', base = food.per[u];
      for (const k of [1, 2, 0.5]) opts.push([one(base * k) + ' ' + u, { kind: u, n: base * k }]);
    } else if (food.count) {
      const n = food.count.n;
      for (const k of [1, 2, 3]) opts.push([k * n + ' ' + (k * n === 1 ? food.count.noun : food.count.word), { kind: 'count', n: k * n }]);
    } else for (const k of [1, 2, 0.5]) opts.push([qty(k) + (k === 1 ? ' serving' : ' servings'), { kind: 'count', n: k }]);
    pending = { type: 'amount', f, part };
    say((unit ? 'I don’t have per-gram numbers for ' + food.name + '. ' : '') + 'How much ' + food.name + '? (1 serving = ' + whole(food.kcal) + ' kcal, ' + one(food.p) + ' g protein' + (food.per?.g ? ', ' + one(food.per.g) + ' g' : '') + ')',
      choices(opts.map(([label, amt]) => [label, () => { part.amt = amt; flow(f); }])));
    return true;
  }
  function askUnknown(f, part) {
    const name = cap(part.text.replace(/^\s*((\d+(?:\.\d+)?)\s*(g|ml|grams?)?|a|an|some|the|my|one|two|three|half)\s+/i, '').replace(/\s+/g, ' ').trim()).slice(0, 60) || 'Food';
    pending = { type: 'unknown', f, part, name };
    say('I don’t know “' + name + '” yet. Type its kcal and protein (like “350 kcal 30 g protein”), or open Ask AI.', row => {
      const form = el('form', 'c13__mini'), k = el('input', 'c13__num'), p = el('input', 'c13__num');
      k.inputMode = 'decimal'; k.placeholder = 'kcal'; k.setAttribute('aria-label', 'kcal for ' + name);
      p.inputMode = 'decimal'; p.placeholder = 'Protein g'; p.setAttribute('aria-label', 'Protein grams for ' + name);
      const go = el('button', 'c13__opt', 'Log it'); go.type = 'submit';
      form.append(k, p, go);
      form.addEventListener('submit', ev => {
        ev.preventDefault();
        if (row.dataset.used !== undefined) return;
        if (customLog(f, part, name, +String(k.value).replace(',', '.'), +String(p.value).replace(',', '.'))) { row.dataset.used = ''; row.querySelectorAll('button,input').forEach(x => { x.disabled = true; }); }
      });
      const ask = button('Open Ask AI', 'c13__link', () => { close(); try { window.CHADUX?.openFood('camera'); const d = document.getElementById('food-description'); if (d && !d.value) d.value = part.text.slice(0, 200); } catch (e) { /* the + button still works */ } });
      return [form, ask];
    });
    return true;
  }
  function customLog(f, part, name, kcal, p) {
    if (!(kcal >= 1 && kcal <= 10000) || !(p >= 0 && p <= 1000)) { say('Type both numbers: kcal (1–10,000) and protein in grams.'); return false; }
    pending = null;
    part.food = { name, kcal, p, c: 0, f: 0, src: 'typed' };
    part.amt = { kind: 'count', n: 1 };
    flow(f);
    return true;
  }
  function commitLog(list, day) {
    pending = null;
    if (!list.length) return;
    const ids = new Set(list.map(e => e.id)), kcal = list.reduce((s, e) => s + e.kcal, 0), a = action();
    const label = list.length === 1 ? list[0].name + ' · ' + whole(list[0].kcal) + ' kcal' : list.length + ' foods · ' + whole(kcal) + ' kcal';
    const ok = A().change({ label, day, kind: 'on', toaster: a.toaster,
      forward: s => ({ ...s, entries: [...s.entries.filter(e => !ids.has(e.id)), ...list] }),
      backward: s => ({ ...s, entries: s.entries.filter(e => !ids.has(e.id)) }) });
    if (!ok) return fail();
    lastEntry = list[list.length - 1].id;
    say('Logged ' + list.map(e => e.name + ' (' + whole(e.kcal) + ' kcal, ' + one(e.protein) + ' g protein)').join(' + ') + (day === today() ? '' : ' for ' + dayFull(day)) + '. ' + todayLine(), a.ui);
  }

  /* ---------- 2) remove / edit entries ---------- */
  const GENERIC = new Set(['it', 'that', 'this', 'one', 'food', 'meal', 'snack', 'entry', 'last', 'thing', 'item', 'planned', 'plan']);
  const hasAll = (name, q) => { const n = new Set(tok(name)); const must = q.filter(w => !SOFT.has(w)).length ? q.filter(w => !SOFT.has(w)) : q; return must.every(w => n.has(w)); };
  function removeIntent(t) {
    if (!/\b(remove|delete|take off|take out|scrap|get rid of|didn'?t (eat|have))\b/.test(t)) return false;
    if (/\b(planned|plan)\b/.test(t)) return false;                // "remove the planned snack": the plans handle it
    const when = whenIn(t, 'past'), day = when.day || today(), s = st();
    const q = tok(t.replace(/\b(remove|delete|take off|take out|scrap|get rid of|from|didn'?t)\b/g, ' ')).filter(w => !GENERIC.has(w));
    let list;
    if (!q.length) {
      const last = lastEntry && s.entries.find(e => e.id === lastEntry);
      if (!last) { say('Which food? Say its name, like “remove the shake”.'); return true; }
      list = [last];
    } else list = s.entries.filter(e => e.day === day && hasAll(e.name, q));
    if (!list.length) {
      const planned = when.said ? [] : plannedMatches(q, today());
      if (planned.length) return dropAsk(planned);
      say('Nothing on ' + dayText(day) + ' matches “' + q.join(' ') + '”. Nothing changed.');
      return true;
    }
    if (list.length > 1) {
      pending = { type: 'which-entry', list };
      say('Which one?', choices(list.slice(0, 5).map(e => [e.name + ' · ' + whole(e.kcal) + ' kcal' + (e.at ? ' · ' + timeOf(e.at) : ''), () => removeAsk(e)])));
      return true;
    }
    return removeAsk(list[0]);
  }
  const timeOf = at => { const d = new Date(at); return Number.isFinite(+d) ? d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Darwin' }) : ''; };
  function removeAsk(e) {
    say('Remove ' + e.name + ' (' + whole(e.kcal) + ' kcal, ' + one(e.protein) + ' g protein) from ' + dayText(e.day) + '?', choices([
      ['Remove', () => removeDo(e), 'c13__opt--danger'],
      ['Keep', () => say('Kept. Nothing changed.')]
    ]));
    return true;
  }
  function removeDo(e) {
    const index = st().entries.findIndex(x => x.id === e.id);
    if (index < 0) { say('That entry is already gone. Nothing changed.'); return; }
    const a = action();
    const ok = A().change({ label: e.name + ' deleted', day: e.day, kind: 'off', toaster: a.toaster,
      forward: x => ({ ...x, entries: x.entries.filter(y => y.id !== e.id) }),
      backward: x => ({ ...x, entries: x.entries.some(y => y.id === e.id) ? x.entries : A().restoreAt(x.entries, [{ e, i: index }]) }) });
    if (!ok) return fail();
    if (lastEntry === e.id) lastEntry = null;
    say('Removed ' + e.name + (e.day === today() ? '' : ' from ' + dayFull(e.day)) + '. ' + todayLine(), a.ui);
  }
  // "that was 3 eggs not 2", "make that 2 shakes", "actually it was 150 g"
  function editIntent(t) {
    const m = t.match(/\b(?:that|it) was\b|\bactually\b|\bmake (?:that|it)\b|\bchange (?:that|it) to\b/);
    if (!m) return false;
    const rest = t.slice(m.index + m[0].length), main = rest.replace(/\b(not|instead of)\b.*$/, ''), newAmt = amountIn(main);
    if (newAmt.kind !== 'count' && newAmt.kind !== 'g' && newAmt.kind !== 'ml') return false;
    const oldM = rest.match(/\b(?:not|instead of)\s+(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|half)\b/);
    const q = tok(main).filter(w => !GENERIC.has(w)), s = st();
    let e = null;
    const last = lastEntry && s.entries.find(x => x.id === lastEntry);
    if (last && (!q.length || hasAll(last.name, q))) e = last;
    if (!e && q.length) e = s.entries.filter(x => x.day === today() && hasAll(x.name, q)).at(-1) || null;
    if (!e) { if (LOG_RE.test(rest)) return false; say('Which entry? Say it like “that was 3 eggs not 2” right after logging, or remove it and log it again.'); return true; }
    let oldN = oldM ? (oldM[1] === 'half' ? 0.5 : NUMW[oldM[1]] || +oldM[1]) : null;
    const portion = String(e.portion || '').match(/^(\d+(?:\.\d+)?)\s*(g|ml)?/);
    if (oldN == null && portion && (newAmt.kind === 'count' ? !portion[2] : portion[2] === newAmt.kind)) oldN = +portion[1];
    if (oldN == null && newAmt.kind === 'count') { const lead = String(e.name).match(/^(\d+(?:\.\d+)?)\s*×/); oldN = lead ? +lead[1] : 1; }
    if (!(oldN > 0) || newAmt.n === oldN) { say('I couldn’t tell how much it was before. Remove it and log it again.'); return true; }
    const k = newAmt.n / oldN, lead = String(e.name).match(/^(\d+(?:\.\d+)?)\s*×\s*(.+)$/), base = lead ? lead[2] : e.name;
    const next = { ...e, kcal: Math.round(e.kcal * k), protein: r1(e.protein * k), carbs: r1((e.carbs || 0) * k), fat: r1((e.fat || 0) * k) };
    if (newAmt.kind === 'count') next.name = svName(base, newAmt.n);
    if (e.portion) {
      // A count keeps the old unit word only when the old portion was a count too ("2 eggs" -> "3 eggs"), never "g".
      const unit = String(e.portion).replace(/^[\d.½¼]+/, ''), svs = ' ' + (newAmt.n === 1 ? 'serving' : 'servings');
      next.portion = qty(newAmt.n) + (newAmt.kind !== 'count' ? ' ' + newAmt.kind : portion && !portion[2] && !/^\s*servings?$/.test(unit) ? unit : svs);
    }
    if (!(next.kcal >= 1)) { say('That amount doesn’t work. Nothing changed.'); return true; }
    say('Change ' + e.name + ' from ' + qty(oldN) + ' to ' + qty(newAmt.n) + '? ' + whole(e.kcal) + ' → ' + whole(next.kcal) + ' kcal, ' + one(e.protein) + ' → ' + one(next.protein) + ' g protein.', choices([
      ['Change', () => {
        const a = action();
        const ok = A().change({ label: next.name + ' · ' + whole(next.kcal) + ' kcal', day: e.day, kind: 'save', toaster: a.toaster,
          forward: x => ({ ...x, entries: x.entries.map(y => (y.id === e.id ? next : y)) }),
          backward: x => ({ ...x, entries: x.entries.map(y => (y.id === e.id ? e : y)) }) });
        if (!ok) return fail();
        say('Changed to ' + next.name + ' (' + whole(next.kcal) + ' kcal, ' + one(next.protein) + ' g protein). ' + todayLine(), a.ui);
      }],
      ['Keep', () => say('Kept. Nothing changed.')]
    ]));
    return true;
  }

  /* ---------- 3) planned food ---------- */
  const plannedOn = (s, k) => (s.planned12 && Array.isArray(s.planned12[k]) ? s.planned12[k] : []);
  function withPlanned(s, k, items) {
    const days = { ...s.planned12 };
    if (items.length) days[k] = items; else delete days[k];
    const next = { ...s };
    if (Object.keys(days).length) next.planned12 = days; else delete next.planned12;
    return next;
  }
  function plannedMatches(q, from, onlyDay) {
    const s = st(), out = [];
    for (const k of Object.keys(s.planned12 || {}).sort()) {
      if (onlyDay ? k !== onlyDay : k < from) continue;
      for (const p of plannedOn(s, k)) if (!q.length || hasAll(p.name, q)) out.push({ item: p, day: k });
    }
    return out;
  }
  function lastPlan() {
    if (!lastPlanned) return null;
    const p = plannedOn(st(), lastPlanned.day).find(x => x.id === lastPlanned.id);
    return p ? [{ item: p, day: lastPlanned.day }] : null;
  }
  function planIntent(t) {
    if (/\b(cut|bulk|maintain|maintenance|phase)\b/.test(t)) return false;
    const verbs = /\b(drop|cancel|unplan|scrap|skip|remove|delete|move|shift|push)\b/;
    if (/\bplan\b/.test(t) && !verbs.test(t) && !/^\s*(what|which|when|how|do|is|are)\b/.test(t) && !/\bmy plans? for\b|^\s*show\b/.test(t)) return planAdd(t);
    if (/\b(move|shift|push)\b/.test(t) && /\bto\b/.test(t)) return planMove(t);
    if (/\b(drop|cancel|unplan|scrap|skip)\b/.test(t) || (/\b(remove|delete)\b/.test(t) && /\bplan(ned)?\b/.test(t))) return planDrop(t);
    return false;
  }
  const amountsMenu = (food, fn) => choices([1, 2].map(n => [n + (n === 1 ? ' serving' : ' servings'), () => fn({ kind: 'count', n })]));
  function planAdd(t, forced) {
    if (!forced && VAGUE_DAY.test(t)) { say(WHICH_DAY); return true; }
    const when = forced ? { day: forced, said: true } : whenIn(t, 'future');
    if (when.error) { say('Plans are for today or later. Say a day like “tomorrow” or “Friday”.'); return true; }
    if (when.ambiguous) { say('Which day?', choices(when.ambiguous.map(d => [dayName(d), () => planAdd(t, d)]))); return true; }
    const day = when.day;
    const body = t.replace(/\bplan(ned)?\b/g, ' ').replace(/\b(for|on)\s+(today|tomorrow|tonight|((next|this)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday))\b/g, ' ')
      .replace(/\b(today|tomorrow|tonight|((next|this)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday))\b/g, ' ').replace(/[?!.]+\s*$/, '');
    const hits = matchFoods(tok(body), catalogue(st()));
    if (!hits.length) { say('I don’t know that food yet. Log it once (or save it), then plan it.'); return true; }
    if (hits.length > 1) { say('Which one?', choices(hits.map(h => [h.name, () => planPut(h, { kind: 'count', n: 1 }, day, body)]))); return true; }
    const amt = amountIn(body);
    if (amt.kind === 'vague' || amt.kind === 'none') { say('How much ' + hits[0].name + '?', amountsMenu(hits[0], a => planPut(hits[0], a, day, body))); return true; }
    return planPut(hits[0], amt, day, body);
  }
  function planPut(food, amt, day, body) {
    const r = servings(food, amt, words(body).map(stem));
    if (r.need) { say('How much ' + food.name + '?', amountsMenu(food, a => planPut(food, a, day, body))); return true; }
    const sv = r.sv, item = { id: A().newId(), name: svName(food.name, sv), kcal: Math.round(food.kcal * sv), p: r1(food.p * sv), c: r1(food.c * sv), f: r1(food.f * sv), at: new Date().toISOString() };
    if (!(item.kcal >= 1) || !validDay(day) || day < today()) { say('That plan doesn’t work. Nothing changed.'); return true; }
    const a = action();
    const ok = A().change({ label: 'Planned · ' + dayName(day), day, toaster: a.toaster,
      forward: s => withPlanned(s, day, [...plannedOn(s, day).filter(p => p.id !== item.id), item]),
      backward: s => withPlanned(s, day, plannedOn(s, day).filter(p => p.id !== item.id)) });
    if (!ok) return fail();
    lastPlanned = { id: item.id, day };
    say('Planned ' + item.name + ' (' + whole(item.kcal) + ' kcal, ' + one(item.p) + ' g protein) for ' + dayFull(day) + '.', a.ui);
    return true;
  }
  function planMove(t) {
    const cut = t.search(/\bto\b(?!.*\bto\b)/), head = t.slice(0, cut), tail = t.slice(cut + 2);
    const q = tok(head.replace(/\b(move|shift|push)\b/g, ' ')).filter(w => !GENERIC.has(w));
    const fromDay = DAYWORD.test(head) ? whenIn(head, 'future').day : null;
    const list = (!q.length && !fromDay && lastPlan()) || plannedMatches(q, today(), fromDay || undefined);
    if (!list.length) { say('I can’t find that planned food. Nothing changed.'); return true; }
    const to = whenIn('for ' + tail, 'future');
    if (to.error || (!to.said && !to.ambiguous)) { say('Move it to which day? Say “tomorrow” or a weekday.'); return true; }
    const go = (hit, day) => {
      if (day < today()) { say('Plans are for today or later. Nothing changed.'); return; }
      if (day === hit.day) { say('It’s already planned for ' + dayText(day) + '. Nothing changed.'); return; }
      const item = hit.item, from = hit.day, index = plannedOn(st(), from).findIndex(p => p.id === item.id), a = action();
      const ok = A().change({ label: 'Moved to ' + dayName(day), day, toaster: a.toaster,
        forward: s => withPlanned(withPlanned(s, from, plannedOn(s, from).filter(p => p.id !== item.id)), day, [...plannedOn(s, day).filter(p => p.id !== item.id), item]),
        backward: s => { const back = withPlanned(s, day, plannedOn(s, day).filter(p => p.id !== item.id)); const items = plannedOn(back, from).filter(p => p.id !== item.id); items.splice(Math.min(index < 0 ? items.length : index, items.length), 0, item); return withPlanned(back, from, items); } });
      if (!ok) return fail();
      lastPlanned = { id: item.id, day };
      say('Moved ' + item.name + ' from ' + dayText(from) + ' to ' + dayFull(day) + '.', a.ui);
    };
    const pick = day => { if (list.length > 1) say('Which one?', choices(list.slice(0, 5).map(h => [h.item.name + ' · ' + dayName(h.day), () => go(h, day)]))); else go(list[0], day); };
    if (to.ambiguous) { say('Which day?', choices(to.ambiguous.map(d => [dayName(d), () => pick(d)]))); return true; }
    pick(to.day);
    return true;
  }
  function planDrop(t) {
    const q = tok(t.replace(/\b(drop|cancel|unplan|scrap|skip|remove|delete)\b/g, ' ')).filter(w => !GENERIC.has(w));
    const named = DAYWORD.test(t) ? whenIn(t, 'future') : null;
    const list = (!q.length && !named && lastPlan()) || plannedMatches(q, today(), named?.day || undefined);
    if (!list.length) { say('No planned food matches that' + (named?.day ? ' on ' + dayText(named.day) : '') + '. Nothing changed.'); return true; }
    return dropAsk(list);
  }
  function dropAsk(list) {
    if (list.length > 1) { say('Which one?', choices(list.slice(0, 5).map(h => [h.item.name + ' · ' + dayName(h.day), () => dropAsk([h])]))); return true; }
    const { item, day } = list[0];
    say('Drop planned ' + item.name + ' (' + whole(item.kcal) + ' kcal) from ' + dayFull(day) + '?', choices([
      ['Drop', () => {
        const index = plannedOn(st(), day).findIndex(p => p.id === item.id);
        if (index < 0) return say('It’s already gone. Nothing changed.');
        const a = action();
        const ok = A().change({ label: 'Planned food removed', day, kind: 'off', toaster: a.toaster,
          forward: s => withPlanned(s, day, plannedOn(s, day).filter(p => p.id !== item.id)),
          backward: s => { const items = plannedOn(s, day).filter(p => p.id !== item.id); items.splice(Math.min(index, items.length), 0, item); return withPlanned(s, day, items); } });
        if (!ok) return fail();
        say('Dropped ' + item.name + ' from ' + dayText(day) + '.', a.ui);
      }, 'c13__opt--danger'],
      ['Keep', () => say('Kept. Nothing changed.')]
    ]));
    return true;
  }

  /* ---------- 4) targets ---------- */
  const MACRO = { protein: 1, carb: 2, carbs: 2, carbohydrate: 2, carbohydrates: 2, fat: 3, fats: 3, kcal: 0, calorie: 0, calories: 0, cal: 0, cals: 0, energy: 0 };
  const LABEL = ['Calories', 'Protein', 'Carbs', 'Fat'], UNIT = [' kcal', ' g', ' g', ' g'];
  const MW = '(protein|carbs?|carbohydrates?|fats?|kcal|calories|calorie|cals?|energy)';
  function targetIntent(t) {
    if (!/\b(set|make|change|bump|raise|lower|up|drop|increase|decrease|reduce)\b/.test(t) || !new RegExp('\\b' + MW + '\\b').test(t)) return false;
    if (/^\s*(what|which|how|when|is|are|do|does)\b/.test(t)) return false;
    t = t.replace(/(\d),(\d{3})\b/g, '$1$2');                             // "2,400" is 2400
    const found = {};
    for (const m of t.matchAll(new RegExp('\\b' + MW + '\\b(?:\\s+(?:target|goal))?\\s*(?:to|=|at|of|:)?\\s*(\\d{1,5}(?:\\.\\d+)?)', 'g'))) found[MACRO[m[1]]] = +m[2];
    for (const m of t.matchAll(new RegExp('(\\d{1,5}(?:\\.\\d+)?)\\s*(?:g|grams)?\\s*(?:of\\s+)?\\b' + MW + '\\b', 'g'))) if (!(MACRO[m[2]] in found)) found[MACRO[m[2]]] = +m[1];
    const keys = Object.keys(found).map(Number);
    if (!keys.length) return false;
    // "bump protein 20g" is a change by 20, not a target of 20: ask for the new number instead of guessing.
    if (/\b(bump|raise|lower|up|increase|decrease|reduce|drop|by)\b/.test(t) && !/\bto\s*\d/.test(t)) { say('Set it to what? Say “set protein to 240”.'); return true; }
    const g = A().goals(today()), now = [g.target, g.proteinGoal, g.carbsGoal, g.fatGoal], next = now.slice();
    for (const i of keys) {
      const v = found[i];
      if (i === 0 ? !(v >= 800 && v <= 10000) : !(v >= 1 && v <= 1000)) { say(LABEL[i] + ' ' + one(v) + UNIT[i] + ' looks wrong. Nothing changed.'); return true; }
      next[i] = i === 0 ? Math.round(v) : r1(v);
    }
    const changed = keys.filter(i => next[i] !== now[i]);
    if (!changed.length) { say('That’s already your target. Nothing changed.'); return true; }
    say('New targets from today (' + dayName(today()) + '): ' + changed.map(i => LABEL[i] + ' ' + one(now[i]) + ' → ' + one(next[i]) + UNIT[i]).join(', ') + '. Past days keep their targets.', choices([
      ['Apply targets', () => applyTargets(next, 'Targets saved')],
      ['Cancel', () => say('Cancelled. Targets unchanged.')]
    ]));
    return true;
  }
  function applyTargets(v, label, extra) {
    const a = action();
    if (!A().setGoals(v, { label, toaster: a.toaster, extra })) return say('Could not save those targets. Nothing changed.');
    const g = A().goals(today());
    if (g.target !== v[0] || g.proteinGoal !== v[1] || g.carbsGoal !== v[2] || g.fatGoal !== v[3]) return fail();
    say('Targets from today: ' + whole(g.target) + ' kcal · ' + one(g.proteinGoal) + ' g protein · ' + one(g.carbsGoal) + ' g carbs · ' + one(g.fatGoal) + ' g fat. ' + todayLine(), a.ui);
  }

  /* ---------- 3b) phase plan (plan13 data) ---------- */
  const KIND = { cut: 'cut', cutting: 'cut', bulk: 'bulk', bulking: 'bulk', maintain: 'maintain', maintenance: 'maintain', maintaining: 'maintain', reset: 'maintain' };
  const phaseName = p => p.name || (p.kind === 'maintain' ? 'Maintenance' : cap(p.kind));
  function phasesOf(s) {
    const list = s.plan13 && Array.isArray(s.plan13.phases) ? s.plan13.phases : [];
    return list.filter(p => p && typeof p.id === 'string' && ['cut', 'maintain', 'bulk'].includes(p.kind) && validDay(p.from) && validDay(p.review)).slice().sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  }
  const unwrap = x => (x && x.phase && typeof x.phase === 'object' ? x.phase : x);
  function currentPhase(s, k) {
    // CHADPlan13.current returns {status, phase, …}: only on / pending / due name a phase that is in force today.
    try { const P = window.CHADPlan13; if (P && typeof P.current === 'function') { const c = P.current(s, k); if (c && typeof c === 'object' && 'status' in c) return ['on', 'pending', 'due'].includes(c.status) && c.phase ? c.phase : null; if (c !== undefined) return unwrap(c) || null; } } catch (e) { /* fall back to the data */ }
    return phasesOf(s).filter(p => p.from <= k).at(-1) || null;
  }
  function upcomingPhases(s, k) {
    try { const P = window.CHADPlan13; if (P && typeof P.upcoming === 'function') { const u = P.upcoming(s, k); if (Array.isArray(u)) return u.map(unwrap).filter(Boolean); } } catch (e) { /* fall back */ }
    return phasesOf(s).filter(p => p.from > k);
  }
  function noPlan() {
    const P = window.CHADPlan13;
    say('Your phase plan isn’t set up yet. Nothing changed.', P && typeof P.open === 'function' ? choices([['Open phase plan', () => { close(); try { P.open({}); } catch (e) { /* plan sheet unavailable */ } }]]) : null);
    return true;
  }
  function phaseIntent(t) {
    const km = t.match(/\b(cut|cutting|bulk|bulking|maintain|maintenance|maintaining|reset|phase)\b/);
    if (!km || !/\b(start|begin|kick off|extend|lengthen)\b/.test(t) || /^\s*(what|which|when|how|is|are|do|does|can|should)\b/.test(t)) return false;
    const s = st(), phases = phasesOf(s), k = today();
    if (!phases.length) return noPlan();
    const kind = KIND[km[1]] || null, cur = currentPhase(s, k), up = upcomingPhases(s, k), starting = /\b(start|begin|kick off)\b/.test(t);
    const pick = kind ? (cur && cur.kind === kind && !starting ? cur : up.find(p => p.kind === kind) || (cur && cur.kind === kind ? cur : null)) : cur;
    if (!pick) { say('No ' + (kind ? (kind === 'maintain' ? 'maintenance' : kind) + ' phase' : 'phase') + ' in your plan to change. Nothing changed.'); return true; }
    const target = phases.find(p => p.id === pick.id);
    if (!target) return noPlan();
    if (!starting) {
      const m = t.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|a)\s*(weeks?|wks?|days?)\b/);
      if (!m) { say('Extend it by how long? Say “2 weeks” or “10 days”.'); return true; }
      const n = m[1] === 'a' ? 1 : NUMW[m[1]] || +m[1], days = /^d/.test(m[2]) ? n : n * 7;
      if (!(days > 0 && days <= 365)) { say('That’s too big a change. Nothing changed.'); return true; }
      const next = phases.map(p => (p.id === target.id ? { ...p, review: shift(p.review, days) } : p.from > target.from ? { ...p, from: shift(p.from, days), review: shift(p.review, days) } : p));
      return phasePreview(s, phases, next, null);
    }
    const when = whenIn(t, 'future');
    if (when.error || (!when.said && !when.ambiguous && !/\bnow\b/.test(t))) { say('Start it on which day? Say “today”, “next Monday” or a weekday.'); return true; }
    const go = day => {
      if (day === target.from) { say(phaseName(target) + ' already starts on ' + dayName(day) + '. Nothing changed.'); return; }
      // The review date stays; a start after it keeps the phase's length and pushes the later phases along.
      const len = Math.max(0, daysBetween(target.from, target.review)), push = day > target.review, delta = push ? daysBetween(target.review, shift(day, len)) : 0;
      const before = phases.filter(p => p.from < target.from && p.id !== target.id).at(-1);
      const next = phases.map(p => {
        if (p.id === target.id) return { ...p, from: day, review: push ? shift(day, len) : p.review };
        if (p.from > target.from) return delta ? { ...p, from: shift(p.from, delta), review: shift(p.review, delta) } : p;
        if (before && p.id === before.id && (p.review >= day || p.review === shift(target.from, -1))) { const end = shift(day, -1); return { ...p, review: end < p.from ? p.from : end }; }
        return p;
      });
      phasePreview(s, phases, next, { id: target.id, day });
    };
    if (when.ambiguous) { say('Which day?', choices(when.ambiguous.map(d => [dayName(d), () => go(d)]))); return true; }
    go(when.day || k);
    return true;
  }
  function phasePreview(s, old, next, started) {
    const lines = [];
    for (const p of next) {
      const o = old.find(x => x.id === p.id);
      if (o.from !== p.from) lines.push(phaseName(p) + ' starts ' + dayName(o.from) + ' → ' + dayName(p.from));
      if (o.review !== p.review) lines.push(phaseName(p) + ' review ' + dayName(o.review) + ' → ' + dayName(p.review));
    }
    if (!lines.length) { say('Nothing to change.'); return true; }
    if (next.some(p => !(p.from <= p.review))) { say('That would make a phase end before it starts. Nothing changed.'); return true; }
    const keep = (s.plan13.phases || []).filter(p => !next.some(x => x.id === p?.id));
    const plan = { ...s.plan13, phases: [...next, ...keep] };
    say('Phase plan: ' + lines.join('. ') + '. Targets stay as they are.', choices([
      ['Save plan', () => {
        const a = action();
        A().setFields({ plan13: plan }, { label: 'Phase plan saved', toaster: a.toaster });
        if (st().plan13 !== plan) return fail();
        say('Phase plan saved. ' + todayLine(), a.ui);
        const p = started && next.find(x => x.id === started.id);
        if (p && started.day <= today() && Array.isArray(p.targets) && p.targets.length === 4) {
          const g = A().goals(today()), t = p.targets.map(Number);
          say(phaseName(p) + ' starts ' + dayText(started.day) + '. Its targets: ' + whole(t[0]) + ' kcal · ' + one(t[1]) + ' g protein · ' + one(t[2]) + ' g carbs · ' + one(t[3]) + ' g fat (now ' + whole(g.target) + ' kcal · ' + one(g.proteinGoal) + ' g protein). Apply them from today?', choices([
            ['Apply targets', () => { const cur = st(), ps = (cur.plan13?.phases || []).map(x => (x && x.id === p.id ? { ...x, startedOn: today() } : x)); applyTargets(t, phaseName(p) + ' targets applied', { plan13: { ...cur.plan13, phases: ps } }); }],
            ['Not now', () => say('Targets unchanged.')]
          ]));
        } else if (p) say('Targets stay as they are until you apply them when ' + phaseName(p) + ' starts.');
      }],
      ['Keep', () => say('Kept. Nothing changed.')]
    ]));
    return true;
  }

  /* ---------- 5) questions about your own data ---------- */
  function readIntent(t) {
    if (!A().targetsReady() && /\b(targets?|goals?|left|remaining|what should i eat|phases?|cut|bulk|maintain)\b/.test(t)) { say('Set your own macros on Today first.'); return true; }
    if (/\bwhat (should|can|do) i (eat|have)\b|\beat next\b|\bnext meal\b|\bwhat(?:'s| is) next\b/.test(t)) return nextFood();
    if (/\bwhat (did )?i (eat|ate|have|had)\b|\bwhat i (ate|had)\b|\bwhat have i (eaten|had)\b/.test(t)) return ate(t);
    if (/\b(what(?:'s| is)?|anything)\b.*\bplanned\b|\bmy plan(s)? for\b|^\s*show (me )?my plan(s|ned)?\b/.test(t)) return plannedRead(t);
    if (/\blast\b.*\b(bench|squat|deadlift|rdl|press|row|curl|pulldown|pull-?ups?|raise|dips?|fly|shrugs?|extension|crunch|lift)\b/.test(t)) return lastLift(t);
    if (/\b(gym|session|workout|training|lifting)\b/.test(t) && /\b(my|today|tomorrow|tonight|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.test(t)) return session(t);
    if (/\bthis week\b|\btracking\b|\bprotein days\b|\bweek so far\b|\bdays\b.*\bhit\b|\bhit\b.*\bprotein\b.*\bweek\b/.test(t)) return week();
    if (/\bmy weight\b|\bweight trend\b|\bweigh-?ins?\b|\bwhat do i weigh\b|\bweight (going|doing)\b/.test(t)) return weight();
    if (/\bmy phase\b|\b(what|which|current) phase\b|\bnext (cut|bulk)\b|\bwhen (is|does) my (next )?(cut|bulk)\b|\bam i (cutting|bulking)\b|\bmy (cut|bulk)\b/.test(t)) return phaseRead(t);
    if (/\bmy (targets?|goals?)\b|\b(protein|calorie|kcal|carb|fat) (target|goal)\b/.test(t)) return targetsRead();
    if (/\b(left|remaining|to go)\b|\bhow am i (doing|going)\b|\bhit (my )?protein\b|\bhow (much|many)\b.*\b(protein|kcal|calories|carbs|fat)\b.*\b(today|left|have i|did i|i've|i have|so far)\b/.test(t)) return left(t);
    return false;
  }
  function left(t) {
    const n = numbers();
    if (/\bprotein\b/.test(t) && !/\b(kcal|calories|cals)\b/.test(t)) say(n.pLeft <= 0.5 ? 'Protein hit today (' + one(n.t.protein) + ' of ' + one(n.g.proteinGoal) + ' g).' : 'Protein left today: ' + whole(n.pLeft) + ' g (' + one(n.t.protein) + ' of ' + one(n.g.proteinGoal) + ' g eaten).');
    else if (/\b(kcal|calories|cals)\b/.test(t) && !/\bprotein\b/.test(t)) say('Calories ' + (n.kLeft >= 0 ? 'left' : 'over') + ' today: ' + whole(Math.abs(n.kLeft)) + ' kcal (' + whole(n.t.kcal) + ' of ' + whole(n.g.target) + ').');
    else {
      const summary = [
        [n.kLeft, 'kcal'], [n.g.proteinGoal - n.t.protein, 'g protein'],
        [n.g.carbsGoal - n.t.carbs, 'g carbs'], [n.g.fatGoal - n.t.fat, 'g fat']
      ];
      say('## Left today\n' + summary.map(([left, unit]) => '- ' + one(Math.abs(left)) + ' ' + unit + (left < 0 ? ' over' : ' left')).join('\n'));
    }
    return true;
  }
  function targetsRead() {
    const g = A().goals(today());
    say('## Targets today\n- ' + whole(g.target) + ' kcal\n- ' + one(g.proteinGoal) + ' g protein\n- ' + one(g.carbsGoal) + ' g carbs\n- ' + one(g.fatGoal) + ' g fat\n\nSay “set protein to 200” to change one.');
    return true;
  }
  function nextFood() {
    const s = st(), k = today(), n = numbers(k), T = window.CHADToday13;
    const items = A().gotoItems(), logged = id => s.entries.some(e => e.day === k && e.goto === id);
    const open = items.filter(i => !logged(i.id) && !(i.group && items.some(o => o.group === i.group && logged(o.id))));
    const now = nowMin(), late = now >= 19 * 60 + 30;
    const next = late ? null : open.find(i => { const end = T?.endOf ? T.endOf(i.when) : null; return end == null || end + 60 >= now; });
    if (next) {
      say('Next: ' + next.name + (next.when ? ' (' + next.when + ')' : '') + ' · ' + one(next.p) + ' g protein · ' + whole(next.kcal) + ' kcal. ' + todayLine(), choices([['Log it', () => {
        const e = entryFor({ name: next.name, kcal: next.kcal, p: next.p, c: next.c || 0, f: next.f || 0, meal: next.meal, goto: next.id, group: next.group }, 1, '1 serving', k, next.meal);
        if (e) commitLog([e], k);
      }]]));
      return true;
    }
    if (n.pLeft <= 0.5) { say('Protein hit. Nothing else needed today. ' + todayLine()); return true; }
    const combo = T?.topUp && T.topUpFoods ? T.topUp(T.topUpFoods(s), n.pLeft, Math.max(0, n.kLeft)) : null;
    if (!combo) { say('Add a protein food. ' + todayLine()); return true; }
    const name = combo.items.map(x => (x.n > 1 ? x.n + ' × ' : '') + x.food.name).join(' + ');
    say('Top-up: ' + name + ' · ' + one(combo.p) + ' g protein · ' + whole(combo.kcal) + ' kcal' + (combo.note ? ' (' + combo.note + ')' : '') + '. ' + todayLine(), choices([['Log it', () => {
      const list = combo.items.map(({ food, n: c }) => entryFor({ name: food.name, kcal: food.kcal, p: food.p, c: food.c || 0, f: food.f || 0, meal: food.meal }, c, c + (c === 1 ? ' serving' : ' servings'), k)).filter(Boolean);
      if (list.length) commitLog(list, k);
    }]]));
    return true;
  }
  function ate(t) {
    const when = whenIn(t, 'past');
    if (when.ambiguous || when.error) { say('Which day? Ask like “what did I eat yesterday”.'); return true; }
    const k = when.day, list = st().entries.filter(e => e.day === k);
    if (!list.length) { say('Nothing logged ' + (k === today() ? 'today' : 'on ' + dayFull(k)) + ' yet.'); return true; }
    const tot = A().totals(list), g = A().goals(k);
    say(cap(dayFull(k)) + ': ' + list.map(e => e.name + ' (' + whole(e.kcal) + ' kcal, ' + one(e.protein) + ' g P)').join('; ') + '. Total ' + whole(tot.kcal) + ' kcal · ' + one(tot.protein) + ' of ' + one(g.proteinGoal) + ' g protein.');
    return true;
  }
  function plannedRead(t) {
    const named = DAYWORD.test(t) ? whenIn(t, 'future') : null, s = st();
    const days = Object.keys(s.planned12 || {}).filter(d => d >= today() && (!named?.day || d === named.day)).sort();
    const list = days.flatMap(d => plannedOn(s, d).map(p => p.name + ' (' + dayName(d) + ', ' + whole(p.kcal) + ' kcal)'));
    say(list.length ? 'Planned: ' + list.join('; ') + '.' : 'Nothing planned' + (named?.day ? ' for ' + dayText(named.day) : '') + '.');
    return true;
  }
  function week() {
    const s = st(), k = today(), mon = Q().monday(k);
    let logged = 0, hit = 0, kcal = 0, days = 0;
    for (let d = mon; d <= k; d = shift(d, 1)) {
      days++;
      const list = s.entries.filter(e => e.day === d);
      if (!list.length) continue;
      const tot = A().totals(list); logged++; kcal += tot.kcal;
      const pg = A().goals(d).proteinGoal; if (pg > 0 && tot.protein >= pg - 0.5) hit++;   // as Crew: 0 = no targets that day
    }
    const seven = window.CHADToday13?.stats ? window.CHADToday13.stats(s, k) : null;
    say('This week (from ' + dayName(mon) + '): logged ' + logged + ' of ' + days + ' day' + (days === 1 ? '' : 's') + ' · protein hit ' + hit + ' of ' + days + (logged ? ' · avg ' + whole(kcal / logged) + ' kcal on logged days' : '') + '.' + (seven ? ' Last 7 days: protein hit ' + seven.hits + '/7.' : '') + ' ' + todayLine());
    return true;
  }
  function session(t) {
    const T = TR(); if (!T) return false;
    const when = whenIn(t, 'session'), k = when.day || today(), plan = T.plan(k);
    let text = cap(dayFull(k)) + ': ' + T.label(k) + (plan.deload ? ' · deload week' : '') + '.';
    if (plan.kind === 'gym') text += ' ' + plan.ex.map(e => e.name + ' ' + T.rx(e)).join(', ') + '.' + (plan.cardio ? ' Cardio: ' + plan.cardio + '.' : '');
    else if (plan.items) text += ' ' + plan.items.join(', ') + '.';
    if (k === today() && T.finished(st().questsV5?.[k])) text += ' Done today.';
    say(text);
    return true;
  }
  function lastLift(t) {
    const T = TR(); if (!T) return false;
    const s = st(), names = [...new Set([...T.index(s).keys(), ...T.WEEK.flatMap(x => x.ex.map(e => e.name))])];
    const q = tok(t.replace(/\b(what|what's|whats|was|is|my|last|lift|set|time|did|do|how|much)\b/g, ' '));
    if (!q.length) { say('Which lift? Ask like “my last bench”.'); return true; }
    const hits = names.filter(n => hasAll(n, q));
    const withData = hits.map(n => ({ n, top: T.last(s, n, shift(today(), 1)) })).filter(x => x.top).sort((a, b) => (a.top.key < b.top.key ? 1 : -1));
    if (!withData.length) { say('No ' + q.join(' ') + ' sets logged yet.' + (hits.length ? ' In your plan: ' + hits.join(', ') + '.' : '')); return true; }
    say(withData.slice(0, 3).map(x => 'Last ' + x.n + ': ' + T.kgText(x.top.kg) + ' kg × ' + x.top.reps + ' (' + dayName(x.top.key) + ')').join('. ') + '.');
    return true;
  }
  function weight() {
    const s = st(), k = today(), w = s.weights13 || {};
    const days = Object.keys(w).filter(d => validDay(d) && d <= k && Number.isFinite(w[d])).sort();
    if (!days.length) { say('No weigh-ins yet. Add one on Today.'); return true; }
    const lastD = days.at(-1), avg = list => list.reduce((a, d) => a + w[d], 0) / list.length;
    const wk = days.filter(d => d > shift(k, -7)), prev = days.filter(d => d <= shift(k, -7) && d > shift(k, -14));
    let text = 'Latest ' + one(w[lastD]) + ' kg (' + dayName(lastD) + ').';
    if (wk.length) text += ' 7-day average ' + one(avg(wk)) + ' kg (' + wk.length + ' weigh-in' + (wk.length === 1 ? '' : 's') + ').';
    if (wk.length && prev.length) { const d = r1(avg(wk) - avg(prev)); text += d === 0 ? ' Same as the week before.' : (d < 0 ? ' Down ' : ' Up ') + one(Math.abs(d)) + ' kg on the week before.'; }
    else if (days.length >= 2) { const first = days.find(d => d > shift(k, -14)) || days[0], d = r1(w[lastD] - w[first]); if (first !== lastD) text += ' ' + (d === 0 ? 'No change' : (d < 0 ? 'Down ' : 'Up ') + one(Math.abs(d)) + ' kg') + ' since ' + dayName(first) + '.'; }
    say(text);
    return true;
  }
  function phaseRead(t) {
    const s = st(), k = today(), cur = currentPhase(s, k), up = upcomingPhases(s, k), g = A().goals(k);
    let text;
    // A pending phase has begun on the calendar but its targets are not applied yet (they wait for a tap on Today).
    const P13 = window.CHADPlan13, pending = !!cur && P13?.current?.(s, k)?.status === 'pending';
    if (cur && pending) text = 'Phase: ' + phaseName(cur) + ' from ' + dayName(cur.from) + ', targets not applied yet, review ' + dayName(cur.review) + '.';
    else if (cur) text = 'Phase: ' + phaseName(cur) + ' since ' + dayName(cur.from) + ', review ' + dayName(cur.review) + '.';
    else { const p = Q().phase(s, k); text = 'Phase: ' + (s.phaseMode === 'custom' ? (P13?.hint?.(s, k) || 'Custom goals') : p[1]) + '.'; }
    const want = /\bcut\b/.test(t) ? 'cut' : /\bbulk\b/.test(t) ? 'bulk' : null;
    if (want) { const n = up.find(p => p.kind === want); text += n ? ' Next ' + want + ': ' + phaseName(n) + ' from ' + dayName(n.from) + '.' : ' No ' + want + ' planned after this.'; }
    else if (up[0]) text += ' Next: ' + phaseName(up[0]) + ' from ' + dayName(up[0].from) + '.';
    say(text + ' Targets today: ' + whole(g.target) + ' kcal · ' + one(g.proteinGoal) + ' g protein.');
    return true;
  }

  /* ---------- typed answers to the last question ---------- */
  function answerPending(t) {
    const p = pending; if (!p) return false;
    if (p.type === 'amount') {
      // Only a bare amount answers it ("2", "150 g", "3 eggs"); any other words are a new message.
      const f0 = p.part.food;
      if (tok(t).some(w => !(f0.allT?.has(w) || w === f0.count?.noun || /^servings?$/.test(w)))) return false;
      const amt = amountIn(/^\s*\d+(\.\d+)?\s*$/.test(t) && p.part.food.per?.g && +t > 10 ? t + ' g' : t);
      if (amt.kind === 'count' || amt.kind === 'g' || amt.kind === 'ml') { pending = null; p.part.amt = amt; flow(p.f); return true; }
      return false;
    }
    if (p.type === 'unknown') {
      if (tok(t).some(w => !['kcal', 'cal', 'calory', 'calorie', 'protein'].includes(w))) return false;
      const k =t.match(/(\d+(?:\.\d+)?)\s*(?:kcal|cal|calories|cals)\b/), pr = t.match(/(\d+(?:\.\d+)?)\s*g?\s*(?:of\s+)?protein\b/) || t.match(/\bprotein\s*(\d+(?:\.\d+)?)/);
      const nums = t.match(/\d+(?:\.\d+)?/g) || [];
      const kcal = k ? +k[1] : nums.length === 2 ? +nums[0] : NaN, prot = pr ? +pr[1] : nums.length === 2 ? +nums[1] : NaN;
      if (Number.isFinite(kcal) && Number.isFinite(prot)) { customLog(p.f, p.part, p.name, kcal, prot); return true; }
      return false;
    }
    if (p.type === 'which') {
      const n = t.match(/^\s*(\d)\s*$/), pick = n ? p.hits[+n[1] - 1] : p.hits.find(h => norm(h.name) === t.trim());
      if (pick) { pending = null; p.f.parts[0].food = pick; flow(p.f); return true; }
      return false;
    }
    if (p.type === 'date') {
      const w = whenIn(t, 'past');
      if (w.said && w.day && p.days.includes(w.day)) { pending = null; p.f.when = w; flow(p.f); return true; }
    }
    return false;
  }

  /* ---------- 6) online (opt-in) ---------- */
  async function askOnline() {
    // Re-check this member's preference at send time: a Retry left on screen must not send once the switch is off.
    if (!aiOn()) { say(LOCAL_ONLY); return; }
    if (busy) { say('One question at a time. Wait for the answer first.'); return; }
    busy = true;
    const think = el('p', 'c13__thinking', 'Thinking…'); think.setAttribute('role', 'status');
    if (logBox) { logBox.append(think); scrollEnd(); }
    // Only turns that were sent online before (questions + answers), never local results that hold journal numbers.
    const turns = msgs.filter(m => m.net).slice(-ONLINE_TURNS).map(m => ({ role: m.role, content: m.text }));
    const asker = who;
    try {
      const crew = window.CHADCrew13;
      if (!crew || typeof crew.coach !== 'function') { const e = new Error('off'); e.code = 'off'; throw e; }
      const out = await crew.coach(turns);
      if (asker !== who) return;
      const reply = String((out && out.reply) || '').slice(0, 4000);
      if (reply) add('assistant', reply, { net: true }); else say(ERR.other, choices([['Retry', () => askOnline()]]));
    } catch (err) {
      if (asker !== who) return;
      const code = err && err.code;
      if (code === 'off' || code === 'not-deployed') say(ERR.off);
      else if (code === 'setting-up') say(ERR.setup);
      else if (code === 'not-joined' || code === 'not-approved') say(ERR.join, choices([['Open Crew', () => { close(); A()?.showView('crew'); }]]));
      else if (code === 'offline') say(ERR.offline);
      else if (code === 'busy') say(ERR.busy);
      else say(ERR.other, choices([['Retry', () => askOnline()]]));
    } finally { think.remove(); if (asker === who) busy = false; }
  }

  /* ---------- one turn ---------- */
  function handle(raw) {
    const text = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 2000);
    if (!text || !A()) return;
    const m = add('user', text), t = norm(text);
    try {
      if (pending && answerPending(t)) return;
      pending = null;
      // A question ("should I drop carbs?", "how do I remove a go-to?") never runs a plan, remove, edit or log;
      // readIntent still answers questions about the member's own numbers.
      const asks = ASKS.test(t);
      if (/^(?:save|export|print|download|make) (?:this|that|the last (?:answer|plan)|it)(?: as (?:a )?pdf)?[.!]?$/.test(t)) {
        const last = [...msgs].reverse().find(x => x.role === 'assistant');
        if (last) say('Your last answer is ready to save.', choices([['Save as PDF', () => window.CHADCoachPrint.open(last.text)]]));
        else say('Ask for a plan first and I can make it into a PDF.');
        return;
      }
      const wantsPlan = /\b(?:create|build|write|design|draft|give me|make me|suggest|put together)\b.*\b(?:plan|menu|programme|program|routine|pdf)\b/.test(t);
      if (!wantsPlan && (targetIntent(t) || phaseIntent(t) || (!asks && (planIntent(t) || removeIntent(t) || editIntent(t))) || readIntent(t) || (!asks && logIntent(t)))) return;
    } catch (err) { console.error('coach13', err); say('Something went wrong on this phone. Nothing was changed.'); return; }
    if (!aiOn()) { say(LOCAL_ONLY); return; }
    m.net = true; persist();
    const node = logBox && [...logBox.querySelectorAll('.c13__msg--me')].at(-1); if (node) node.dataset.net = '';
    askOnline();
  }

  /* ---------- the sheet ---------- */
  function bar(text, undo) {
    if (!barBox) return;
    clearTimeout(barTimer);
    barBox.replaceChildren(el('span', 'c13__bar-t', text));
    if (undo) { const b = button('Undo', 'c13__act', () => { barBox.hidden = true; undo(); }); b.dataset.act = 'undo'; barBox.append(b); }
    barBox.hidden = false;
    barTimer = setTimeout(() => { barBox.hidden = true; }, 8000);
  }
  function numbersText() {
    const n = numbers();
    return 'My numbers today: ' + whole(n.t.kcal) + ' of ' + whole(n.g.target) + ' kcal, ' + one(n.t.protein) + ' of ' + one(n.g.proteinGoal) + ' g protein, ' + one(n.t.carbs) + ' of ' + one(n.g.carbsGoal) + ' g carbs, ' + one(n.t.fat) + ' of ' + one(n.g.fatGoal) + ' g fat. ';
  }
  const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 132) + 'px'; };
  function paintChips() {
    if (!chipsBox) return;
    const list = SUGGEST.map(([label, q]) => button(label, 'c13__chip', () => handle(q)));
    if (aiOn() && A()?.targetsReady()) {
      const b = button('Add my numbers', 'c13__chip c13__chip--add', () => { input.value = numbersText() + input.value; grow(); input.focus(); input.setSelectionRange(input.value.length, input.value.length); });
      b.id = 'coach13-numbers'; list.push(b);
    }
    chipsBox.replaceChildren(...list);
  }
  function paintHead() {
    if (!dlg) return;
    const name = window.CHADProfile13?.name?.(who);
    whoBox.textContent = (name ? name + (/s$/i.test(name) ? '’' : '’s') + ' chat' : 'Your chat') + ' · on this phone only';
    aiSwitch.checked = aiOn();
  }
  function build() {
    dlg = el('dialog', 'c13'); dlg.id = 'coach13'; dlg.setAttribute('aria-labelledby', 'coach13-title'); dlg.setAttribute('aria-modal', 'true');
    const head = el('header', 'c13__head'), titles = el('div', 'c13__titles'), h = el('h2', 'c13__title', 'Coach');
    h.id = 'coach13-title'; h.tabIndex = -1;
    whoBox = el('p', 'c13__who');
    titles.append(h, whoBox);
    const clear = button('Clear', 'c13__quiet', () => {
      if (!msgs.length) return bar('Nothing to clear.');
      clearTimeout(barTimer);
      const yes = button('Clear chat', 'c13__opt c13__opt--danger', clearChat); yes.id = 'coach13-clear-yes';
      const no = button('Keep', 'c13__opt', () => { barBox.hidden = true; }); no.id = 'coach13-clear-no';
      barBox.replaceChildren(el('span', 'c13__bar-t', 'Clear this chat? Your food log stays.'), yes, no);
      barBox.hidden = false;
    });
    clear.id = 'coach13-clear';
    const x = button('', 'c13__close', close); x.setAttribute('aria-label', 'Close coach'); x.id = 'coach13-close';
    x.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
    head.append(titles, clear, x);
    const ai = el('div', 'c13__ai'), lab = el('label', 'c13__switch');
    aiSwitch = el('input'); aiSwitch.type = 'checkbox'; aiSwitch.id = 'coach13-ai'; aiSwitch.setAttribute('role', 'switch');
    aiSwitch.addEventListener('change', () => { setAi(aiSwitch.checked); paintChips(); });
    lab.append(el('span', 'c13__switch-t', 'Online answers'), aiSwitch, el('span', 'c13__knob'));
    const note = el('p', 'c13__note', PRIVACY); note.id = 'coach13-privacy';
    aiSwitch.setAttribute('aria-describedby', 'coach13-privacy');
    ai.append(lab, note);
    logBox = el('div', 'c13__log'); logBox.id = 'coach13-log'; logBox.setAttribute('role', 'log'); logBox.setAttribute('aria-live', 'polite'); logBox.setAttribute('aria-label', 'Coach chat'); logBox.tabIndex = 0;
    barBox = el('div', 'c13__bar'); barBox.id = 'coach13-bar'; barBox.setAttribute('role', 'status'); barBox.hidden = true;
    chipsBox = el('div', 'c13__chips'); chipsBox.id = 'coach13-chips';
    const form = el('form', 'c13__composer'), lbl = el('label', 'c13__sr', 'Message the coach');
    input = el('textarea', 'c13__input'); input.id = 'coach13-input'; input.rows = 1; input.maxLength = 2000; input.placeholder = 'Log food, plan or ask'; input.setAttribute('enterkeyhint', 'send'); input.autocomplete = 'off';
    lbl.htmlFor = 'coach13-input';
    const send = el('button', 'c13__send', 'Send'); send.type = 'submit'; send.id = 'coach13-send';
    form.append(lbl, input, send);
    form.addEventListener('submit', ev => { ev.preventDefault(); const v = input.value; if (!v.trim()) { input.focus(); return; } input.value = ''; grow(); handle(v); });
    input.addEventListener('input', grow);
    input.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); send.click(); } });
    dlg.append(head, ai, logBox, barBox, chipsBox, form);
    dlg.addEventListener('cancel', ev => { ev.preventDefault(); close(); });             // Escape closes
    dlg.addEventListener('keydown', trap);
    dlg.addEventListener('close', () => { document.documentElement.classList.remove('c13-on'); fit(true); });
    document.body.append(dlg);
  }
  // Focus trap: Tab and Shift+Tab move through the sheet's own controls only, wrapping at the ends.
  function trap(ev) {
    if (ev.key !== 'Tab') return;
    const f = [...dlg.querySelectorAll('button:not([disabled]),input:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(n => n.getClientRects().length);
    if (!f.length) return;
    ev.preventDefault();
    const i = f.indexOf(document.activeElement);
    const next = i < 0 ? (ev.shiftKey ? f[f.length - 1] : f[0]) : f[(i + (ev.shiftKey ? -1 : 1) + f.length) % f.length];
    next.focus({ preventScroll: false });
  }
  // Keyboard aware: the sheet follows the visual viewport, so the composer stays above the iOS keyboard.
  function fit(reset) {
    if (!dlg) return;
    const vv = window.visualViewport;
    if (reset || !vv || !dlg.open) { dlg.style.height = ''; dlg.style.transform = ''; return; }
    dlg.style.height = Math.round(vv.height) + 'px';
    dlg.style.transform = vv.offsetTop ? 'translateY(' + Math.round(vv.offsetTop) + 'px)' : '';
  }
  if (window.visualViewport) { visualViewport.addEventListener('resize', () => fit()); visualViewport.addEventListener('scroll', () => fit()); }
  function clearChat() {
    const saved = msgs.slice(), id = who;
    msgs = []; pending = null; persist(); paintLog();
    bar('Chat cleared.', () => { if (who !== id) return; msgs = saved.concat(msgs).slice(-CAP); persist(); paintLog(); });
  }
  function open() {
    if (!A()) return;
    window.CHADCrew13?.refresh();
    if (!dlg) build();
    useMember();
    paintHead(); paintChips(); paintLog();
    barBox.hidden = true;
    if (!dlg.open) { opener = document.activeElement; dlg.showModal(); }
    document.documentElement.classList.add('c13-on');
    fit();
    document.getElementById('coach13-title')?.focus({ preventScroll: true });
    scrollEnd();
  }
  function close() {
    if (!dlg || !dlg.open) return;
    dlg.close();
    const back = opener && opener.isConnected && opener.getClientRects().length ? opener : document.getElementById('open-coach');
    try { back?.focus({ preventScroll: true }); } catch (e) { /* focus is best effort */ }
  }

  /* ---------- entry points: Today's date bar + Settings ---------- */
  const ICON = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 17h-7.2L7.5 20.3V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M8 10.2h8M8 13.2h5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';
  function mount() {
    const gear = document.getElementById('open-settings');
    const entry = document.getElementById('open-coach');
    if (entry) entry.onclick = open;
    else if (gear) {
      const b = button('', 'c13-open', open); b.id = 'open-coach'; b.setAttribute('aria-label', 'Coach'); b.innerHTML = ICON;
      gear.before(b);
    }
    const help = document.getElementById('help-settings');
    if (help && !document.getElementById('settings-coach')) {
      const h = el('h2', 'ch-list-h', 'Coach'), list = el('div', 'ch-list'), row = button('', 'ch-cell c13-row', open);
      row.id = 'settings-coach';
      row.append(el('span', 'ch-cell__title ch-grow', 'Coach'), el('span', 'c13-row__sub', 'Log, plan and ask'));
      list.append(row);
      const anchor = help.previousElementSibling && help.previousElementSibling.classList.contains('ch-list-h') ? help.previousElementSibling : help;
      anchor.before(h, list);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true }); else mount();
  // Another view (a tab, the Crew link) closes the coach; a new profile shows that member's own chat only.
  document.addEventListener('chad:view', () => { if (dlg && dlg.open) close(); });
  document.addEventListener('chad:profile', () => { if (useMember() && dlg) { paintHead(); paintChips(); paintLog(); } });
  window.addEventListener('storage', e => { if (dlg && dlg.open && who && e.key === chatKey(who)) { msgs = loadChat(who); paintLog(); } });

  window.CHADCoach13 = { open, close, isOpen: () => !!(dlg && dlg.open), member: () => who || memberNow() };
})();
