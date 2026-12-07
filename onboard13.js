'use strict';
// CHAD v13 · first-run profile pick. One shared URL: a new phone picks who it belongs to once, then lands on Today
// every time. The pick is a LOCAL profile only (localStorage chad.profile13): it grants no Crew access. Crew access is
// a device key approved by the owner inside the app (crew13.js). An existing installation (a journal already on this
// device) is Arjunsells' phone and never sees this screen: it is set to m1 silently, its data untouched.
(() => {
  const KEY = 'chad.profile13';
  const PEOPLE = [['m1', 'Arjunsells'], ['m2', 'Dream'], ['m3', 'Steinbeezy']];
  const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && /^m[1-4]$/.test(v.memberId) ? v : null; } catch { return null; } };
  const write = memberId => { try { localStorage.setItem(KEY, JSON.stringify({ memberId, at: new Date().toISOString() })); return true; } catch { return false; } };
  const hasJournal = () => { try { const j = JSON.parse(localStorage.getItem('rec-calories-v1') || 'null'); return !!(j && Array.isArray(j.entries) && (j.entries.length || j.questsV5 || j.workouts || j.goto12)); } catch { return false; } };
  const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
  let held = null;                                                // existing install whose storage is full: m1 for this session
  function profile() {
    let p = read();
    if (!p && hasJournal()) { write('m1'); p = read() || (held = { memberId: 'm1', at: null }); }   // existing install: Arjunsells, no picker (even when storage is full)
    return p;
  }
  function show() {
    const root = document.createElement('section');
    root.id = 'onboard13'; root.className = 'ob13'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'ob13-title');
    const brand = document.createElement('p'); brand.className = 'ob13__brand'; brand.textContent = 'CHAD';
    const h = document.createElement('h1'); h.id = 'ob13-title'; h.className = 'ob13__title'; h.textContent = 'Who’s this phone for?';
    const sub = document.createElement('p'); sub.className = 'ob13__sub'; sub.textContent = 'Pick once. Your food, weight and gym stay on this phone.';
    const list = document.createElement('div'); list.className = 'ob13__list';
    for (const [id, name] of PEOPLE) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ob13__pick'; b.dataset.member = id; b.textContent = name;
      b.onclick = () => { if (!write(id)) { sub.textContent = 'Storage is full or blocked. Free some space and try again.'; return; } root.remove(); document.documentElement.classList.remove('ob13-on'); document.dispatchEvent(new CustomEvent('chad:profile', { detail: read() })); window.CHADApp?.showView('today'); };
      list.append(b);
    }
    root.append(brand, h, sub, list);
    if (ios() && !standalone()) { const tip = document.createElement('p'); tip.className = 'ob13__tip'; tip.textContent = 'Tip: tap Share, then Add to Home Screen.'; root.append(tip); }
    const foot = document.createElement('p'); foot.className = 'ob13__foot'; foot.textContent = 'Styled with Dreamnalot';
    root.append(foot);
    document.body.append(root);
    root.querySelector('button')?.focus({ preventScroll: true });
  }
  const p = profile();
  // repick(): show the picker again (the quiz's Back on its first step). A new pick overwrites the local profile and
  // dispatches 'chad:profile' again; nothing else changes.
  const repick = () => { if (document.getElementById('onboard13')) return; document.documentElement.classList.add('ob13-on'); show(); };
  window.CHADProfile13 = { get: () => read() || held, name: id => (PEOPLE.find(x => x[0] === id) || [])[1] || null, people: PEOPLE.slice(), repick };
  if (!p) { document.documentElement.classList.add('ob13-on'); if (document.body) show(); else addEventListener('DOMContentLoaded', show, { once: true }); }
})();
