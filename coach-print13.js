'use strict';

(() => {
  const styles = `
    .coach-print {
      box-sizing: border-box;
      inset: 0;
      width: min(40rem, calc(100% - 24px));
      max-height: calc(100% - 24px);
      border: 0;
      border-radius: 16px;
      padding: clamp(16px, 5vw, 36px);
      background: #fff;
      color: #161616;
      font: 16px/1.55 system-ui, sans-serif;
      overflow: auto;
    }
    .coach-print::backdrop { background: rgb(0 0 0 / .65); }
    .coach-print h1 { margin: 0 0 1rem; font-size: 1.6rem; }
    .coach-print h2 { margin: 1em 0 .3em; font-size: 1.1rem; break-after: avoid; }
    .coach-print p, .coach-print ul { margin: 0 0 .75em; overflow-wrap: anywhere; }
    .coach-print ul { padding-inline-start: 1.4em; }
    .coach-print li { break-inside: avoid; }
    .coach-print-actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .coach-print-actions button {
      min-height: 44px;
      padding: 0 14px;
      border: 0;
      border-radius: 8px;
      background: #eee;
      color: #161616;
      font: inherit;
      cursor: pointer;
    }
    .coach-print-actions button:first-child { background: #fce424; font-weight: 650; }
    @media print {
      @page { margin: 16mm; }
      html:has(body > .coach-print[open]), body:has(> .coach-print[open]) {
        margin: 0 !important;
        padding: 0 !important;
        height: auto !important;
        overflow: visible !important;
        background: #fff !important;
      }
      body:has(> .coach-print[open]) > :not(.coach-print),
      .coach-print-actions { display: none !important; }
      .coach-print[open] {
        position: static;
        box-sizing: border-box;
        width: 100%;
        max-width: none;
        max-height: none;
        margin: 0;
        padding: 0;
        border-radius: 0;
        overflow: visible;
        font-size: 11pt;
      }
      .coach-print::backdrop { display: none; }
    }
  `;

  const element = (tag, text) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function appendAnswer(container, answer) {
    let list;
    let listType;
    for (const line of answer.split(/\r?\n/)) {
      const text = line.trim();
      const bullet = text.match(/^(?:[-*•]|(\d+)[.)])\s+(.+)$/);
      if (bullet) {
        const type = bullet[1] ? 'ol' : 'ul';
        if (!list || type !== listType) {
          list = element(type);
          listType = type;
          if (bullet[1]) list.start = Number(bullet[1]);
          container.append(list);
        }
        list.append(element('li', bullet[2].replaceAll('**', '')));
        continue;
      }
      list = null;
      if (!text) continue;
      const heading = text.match(/^(?:#{1,6}\s+(.+)|\*\*(.+)\*\*)$/);
      container.append(element(heading ? 'h2' : 'p', (heading?.[1] || heading?.[2] || text).replaceAll('**', '')));
    }
  }

  function open(answer) {
    if (typeof answer !== 'string' || !answer.trim()) return false;
    const dialog = element('dialog');
    dialog.className = 'coach-print';
    dialog.setAttribute('aria-label', 'CHAD Coach export');
    const style = element('style', styles);
    const print = element('button', 'Print or save PDF');
    const close = element('button', 'Done');
    print.type = close.type = 'button';
    print.addEventListener('click', () => window.print());
    close.addEventListener('click', () => dialog.close());
    const actions = element('div');
    actions.className = 'coach-print-actions';
    actions.append(print, close);
    dialog.append(style, element('h1', 'CHAD Coach'));
    appendAnswer(dialog, answer);
    dialog.append(actions);
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    document.body.append(dialog);
    dialog.showModal();
    return true;
  }

  window.CHADCoachPrint = { open };
})();
