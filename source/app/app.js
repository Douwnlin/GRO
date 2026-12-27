const ICONS = {
  today: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  tasks: '<circle cx="12" cy="12" r="8"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
  notes: '<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M8.5 9h7M8.5 13h7M8.5 16.5h4"/>',
  mail: '<rect x="3.5" y="6" width="17" height="12" rx="2"/><path d="M4 8l8 6 8-6"/>',
  track: '<path d="M3 12h4l2.5-6 4 12 2.5-6H21"/>',
  money: '<circle cx="12" cy="12" r="8"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.7-1.5-1.6 0-2.8 1-2.8 2.3 0 3 5.7 1.5 5.7 4.4 0 1.3-1.2 2.3-2.9 2.3-1.3 0-2.4-.6-2.9-1.7M8 11.5h5M8 13.5h5"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.2-4.2"/>',
  anna: '<path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/><path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4"/><path d="M17.599 6.5a3 3 0 0 0 .399-1.375"/><path d="M6.003 5.125A3 3 0 0 0 6.401 6.5"/><path d="M3.477 10.896a4 4 0 0 1 .585-.396"/><path d="M19.938 10.5a4 4 0 0 1 .585.396"/><path d="M6 18a4 4 0 0 1-1.967-.516"/><path d="M19.967 17.484A4 4 0 0 1 18 18"/>',
  chat: '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4z"/>',
  mic: '<rect x="9" y="4" width="6" height="10" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v3M9 20h6"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  gear: '<path d="M19.42 10.34 L22.11 10.68 L22.11 13.32 L19.42 13.66 L18.42 16.07 L20.09 18.22 L18.22 20.09 L16.07 18.42 L13.66 19.42 L13.32 22.11 L10.68 22.11 L10.34 19.42 L7.93 18.42 L5.78 20.09 L3.91 18.22 L5.58 16.07 L4.58 13.66 L1.89 13.32 L1.89 10.68 L4.58 10.34 L5.58 7.93 L3.91 5.78 L5.78 3.91 L7.93 5.58 L10.34 4.58 L10.68 1.89 L13.32 1.89 L13.66 4.58 L16.07 5.58 L18.22 3.91 L20.09 5.78 L18.42 7.93Z"/><circle cx="12" cy="12" r="3.2"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10 11v5M14 11v5"/>',
  style: '<path d="M5 8h9M18 8h1M5 16h1M10 16h9"/><circle cx="16" cy="8" r="2"/><circle cx="8" cy="16" r="2"/>',
};
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.innerHTML = ICONS[name];
  return s;
}

// ---- pop-out windows: drag a rail icon out to float that page; ✕ sends it back to its slot ----
const PAGES = ['anna', 'today', 'mail', 'notes', 'tasks', 'track', 'money'];
const winsOf = () => (S.wins && typeof S.wins === 'object') ? S.wins : (S.wins = {});
// Two kinds of pop-out: real OS windows (desktop app / file://) tracked in RealWins, or floating in-app windows (S.wins, used on the web).
const RealWins = {};
const SOLO = ((location.hash.match(/^#win=(\w+)/) || [])[1]) || '';   // this window IS a popped-out page
const hasBridge = !!window.groDesktop;   // set by the Windows app: it opens real windows itself
const canRealWin = () => !SOLO && (hasBridge || (/^(file|https?):$/.test(location.protocol) && typeof window.open === 'function'));
const PendingWins = {};   // real windows waiting for the page inside them to say hello
const isOut = id => !SOLO && (!!winsOf()[id] || !!RealWins[id]);
const isReal = id => !!RealWins[id];
window.groWinReady = id => { if (PendingWins[id]) { clearTimeout(PendingWins[id]); delete PendingWins[id]; } };
window.groWinClosed = id => { if (RealWins[id]) { delete RealWins[id]; App.render(); } };
setInterval(() => { Object.keys(RealWins).forEach(id => { if (RealWins[id].closed) window.groWinClosed(id); }); }, 600);
const WinUI = { z: 20, drag: null, justDragged: false };
const clampWin = w => {
  w.w = Math.max(320, Math.min(w.w || 760, innerWidth - 20)); w.h = Math.max(240, Math.min(w.h || 540, innerHeight - 20));
  w.x = Math.max(0, Math.min(w.x || 0, innerWidth - w.w)); w.y = Math.max(0, Math.min(w.y || 0, innerHeight - w.h)); return w;
};
function frontWin(id) {
  const node = $('#win-' + id); if (!node) return;
  if (++WinUI.z > 48) { WinUI.z = 20; $$('.fwin').sort((a, b) => a.style.zIndex - b.style.zIndex).forEach(n => { n.style.zIndex = ++WinUI.z; }); WinUI.z++; }
  node.style.zIndex = WinUI.z;
}
function popOut(id, x, y, sx, sy) {
  if (isOut(id)) return;
  if (hasBridge && !SOLO) {
    window.groDesktop.popOut(id).then(ok => {
      if (!ok) return popFloating(id, x, y);
      RealWins[id] = { closed: false, focus: () => window.groDesktop.focus(id) };
      TodayUI.proposal = null; commit(); if (!isOut(App.view)) history.replaceState(null, '', '#' + App.view);
    }).catch(() => popFloating(id, x, y));
    return;
  }
  if (canRealWin()) {
    const w = window.open(location.href.split('#')[0] + '#win=' + id, 'gro-' + id, `popup=yes,width=980,height=700,left=${Math.round((sx ?? screenX + x) - 300)},top=${Math.round((sy ?? screenY + y) - 16)}`);
    if (w) {
      RealWins[id] = w; TodayUI.proposal = null; commit(); if (!isOut(App.view)) history.replaceState(null, '', '#' + App.view);
      // Some hosts open a blank or blocked window. If the page inside never says hello, fall back to a floating window.
      PendingWins[id] = setTimeout(() => { delete PendingWins[id]; try { w.close(); } catch (e) {} delete RealWins[id]; popFloating(id, x, y); toast('Could not open a separate window here, so it floats inside GRO instead.'); }, 3000);
      return;
    }
  }
  popFloating(id, x, y);
}
function popFloating(id, x, y) {
  winsOf()[id] = clampWin({ x: x - 200, y: y - 16, w: 760, h: 540 });
  TodayUI.proposal = null; commit();
  if (!isOut(App.view)) history.replaceState(null, '', '#' + App.view);
  frontWin(id);
}
function popIn(id) {
  delete winsOf()[id]; const n = $('#win-' + id); if (n) n.remove();
  if (App.view === id) history.replaceState(null, '', '#' + id);
  commit();
}
function focusWin(id) { if (RealWins[id]) { try { RealWins[id].focus(); } catch (e) {} return; } frontWin(id); const n = $('#win-' + id); if (n) { n.classList.remove('flash'); void n.offsetWidth; n.classList.add('flash'); } }
function buildWin(id) {
  const w = winsOf()[id];
  const head = el('header', { class: 'fhead' }, icon(id), el('b', {}, PAGE_NAMES[id]), el('span', { class: 'grow' }),
    el('button', { class: 'fx', title: 'Return to GRO', 'aria-label': 'Return ' + PAGE_NAMES[id] + ' to GRO', onclick: () => popIn(id) }, '✕'));
  const box = el('section', { class: 'fwin', id: 'win-' + id, role: 'dialog', 'aria-label': PAGE_NAMES[id] }, head, el('div', { class: 'fbody v-' + id }));
  box.addEventListener('pointerdown', () => frontWin(id), true);
  head.addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('button')) return;
    const w0 = winsOf()[id], dx = e.clientX - w0.x, dy = e.clientY - w0.y; head.setPointerCapture(e.pointerId); head.classList.add('grab');
    const mv = ev => { w0.x = ev.clientX - dx; w0.y = ev.clientY - dy; clampWin(w0); box.style.left = w0.x + 'px'; box.style.top = w0.y + 'px'; };
    const up = () => { head.removeEventListener('pointermove', mv); head.removeEventListener('pointerup', up); head.removeEventListener('pointercancel', up); head.classList.remove('grab'); save(); };
    head.addEventListener('pointermove', mv); head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up);
  });
  if (window.ResizeObserver) { let first = true, tm; new ResizeObserver(() => { if (first) { first = false; return; } const w1 = winsOf()[id]; if (!w1) return; w1.w = box.offsetWidth; w1.h = box.offsetHeight; clearTimeout(tm); tm = setTimeout(save, 300); }).observe(box); }
  document.body.append(box); frontWin(id); return box;
}
function renderWins() {
  $$('.fwin').forEach(n => { if (!isOut(n.id.slice(4))) n.remove(); });
  Object.keys(winsOf()).filter(id => Views[id]).forEach(id => {
    const w = clampWin(winsOf()[id]), box = $('#win-' + id) || buildWin(id);
    Object.assign(box.style, { left: w.x + 'px', top: w.y + 'px', width: w.w + 'px', height: w.h + 'px' });
    Views[id].render($('.fbody', box));
  });
}
function railDrag(e, id) {
  if (e.button || e.pointerType === 'touch') return;
  const x0 = e.clientX, y0 = e.clientY; let ghost = null;
  const mv = ev => {
    if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) { try { e.target.setPointerCapture(e.pointerId); } catch (_) {} ghost = el('div', { class: 'dragghost' }, icon(id), PAGE_NAMES[id]); document.body.append(ghost); document.body.classList.add('dragging-page'); }
    if (ghost) { ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px'; ghost.classList.toggle('back', ev.clientX < $('#rail').offsetWidth); }
  };
  const end = ev => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    if (!ghost) return; ghost.remove(); document.body.classList.remove('dragging-page');
    WinUI.justDragged = true; setTimeout(() => { WinUI.justDragged = false; }, 0);
    const overRail = ev.clientX >= 0 && ev.clientX < $('#rail').offsetWidth && ev.clientY >= 0 && ev.clientY <= innerHeight;
    if (isReal(id)) { focusWin(id); return; }
    if (ev.type === 'pointerup' && !overRail) isOut(id) ? (winsOf()[id].x = ev.clientX - 200, winsOf()[id].y = ev.clientY - 16, save(), renderWins(), focusWin(id)) : popOut(id, ev.clientX, ev.clientY, ev.screenX, ev.screenY);
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', end);
}

// Narrow screens: the Mail and Tasks menus sit in a drawer on the left, opened with a small lip button.
const Drawer = {
  lip: null, view: '',
  set(open) {
    document.body.classList.toggle('drawer-open', open);
    if (!this.lip) return;
    this.lip.textContent = open ? '<' : '>';
    this.lip.title = open ? 'Close menu' : 'Open menu';
    this.lip.setAttribute('aria-label', this.lip.title);
    this.lip.setAttribute('aria-expanded', String(open));
  },
  sync(view) {
    const has = view === 'mail' || view === 'tasks';
    if (!this.lip) {
      this.lip = el('button', { class: 'drawer-lip', type: 'button', 'data-user': '1', onclick: () => this.set(!document.body.classList.contains('drawer-open')) });
      const shade = el('div', { class: 'drawer-shade', onclick: () => this.set(false) });
      document.body.append(shade, this.lip);
      // Picking a place in the drawer closes it.
      document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.side .snav, .side button.wide')) this.set(false); });
      addEventListener('keydown', e => { if (e.key === 'Escape') this.set(false); });
    }
    document.body.classList.toggle('hasdrawer', has);
    if (view !== this.view || !has) { this.view = view; this.set(false); }
  }
};

const App = {
  view: 'anna',
  badge(id) {
    if (id === 'tasks') return S.tasks.filter(t => !t.done && t.due && t.due <= today()).length;
    if (id === 'mail') { wakeSnoozed(); return unreadCount(); }
    return 0;
  },
  renderNav() {
    const items = [['anna', 'Anna'], ['today', 'Calendar'], ['mail', 'Mail'], ['notes', 'Notes'], ['tasks', 'Tasks'], ['track', 'Track'], ['money', 'Money']];
    $('#rail').replaceChildren(...items.map(([id, label]) => {
      const b = this.badge(id);
      const out = isOut(id);
      return el('a', { href: '#' + id, draggable: false, class: out ? 'out' : this.view === id ? 'on' : '', title: out ? label + ' is in its own window. Click to bring it forward, drag to move it.' : 'Click to open. Drag out to pop into a window.',
        onpointerdown: e => railDrag(e, id), ondragstart: e => e.preventDefault(), onclick: e => { if (WinUI.justDragged) e.preventDefault(); } }, icon(id), label, b ? el('span', { class: 'badge' }, String(b)) : null);
    }),
    el('button', { class: 'railbtn' + (this.view === 'settings' ? ' on' : ''), title: 'Settings', onclick: () => { location.hash = '#settings'; } }, icon('gear'), 'Settings'));
  },
  render() {
    if (SOLO) { this.view = SOLO; applyLook(SOLO); const r = $('#view'); r.className = 'v-' + SOLO; Views[SOLO].render(r); Drawer.sync(SOLO); return; }
    if (isOut(this.view)) { const f = PAGES.find(p => !isOut(p)); if (f) this.view = f; }
    applyLook(this.view);
    this.renderNav();
    const root = $('#view');
    root.className = 'v-' + this.view;
    if (isOut(this.view)) root.replaceChildren(el('p', { class: 'empty big' }, 'Every page is open in its own window. Close one (✕) to bring it back here.'));
    else Views[this.view].render(root);
    Drawer.sync(isOut(this.view) ? '' : this.view);
    renderWins();
  }
};

function route() {
  if (SOLO) { App.render(); return; }
  const name = location.hash.slice(1);
  if (Views[name] && isOut(name)) { history.replaceState(null, '', '#' + (isOut(App.view) ? name : App.view)); App.render(); focusWin(name); return; }
  App.view = Views[name] ? name : 'anna';
  App.render();
}
window.addEventListener('hashchange', route);
setInterval(() => { if ((App.view === 'today' || isOut('today')) && Views.today.tick) Views.today.tick(); App.renderNav(); }, 30000);
route();

if (SOLO && Views[SOLO]) {
  try { window.opener && window.opener.groWinReady && window.opener.groWinReady(SOLO); } catch (e) {}
  document.body.classList.add('solo-win'); document.title = PAGE_NAMES[SOLO] + ' · GRO';
  window.addEventListener('beforeunload', () => { try { window.opener && window.opener.groWinClosed && window.opener.groWinClosed(SOLO); } catch (e) {} });
}
// Several windows share one saved copy of the data: when another window saves, load it here.
window.addEventListener('storage', e => {
  if (e.key !== KEY || !e.newValue) return;
  clearTimeout(App._sync); App._sync = setTimeout(() => {
    let n; try { n = JSON.parse(e.newValue); } catch (_) { return; }
    const keep = S.wins; S = Object.assign(DEFAULTS(), n); S.wins = keep || {};
    const a = document.activeElement;
    if (dialogOpen() || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) { App.renderNav(); return; }
    App.render();
  }, 120);
});

if (hasBridge && !SOLO) {
  window.groDesktop.onClosed(id => window.groWinClosed(id));
  window.groDesktop.list().then(ids => { ids.forEach(id => { RealWins[id] = { closed: false, focus: () => window.groDesktop.focus(id) }; }); if (ids.length) App.render(); }).catch(() => {});
}

if (window.groDesktop) Bob.run();   // BOB lives on this PC, so only the Windows app talks to him
if (window.groDesktop && window.groDesktop.update && !SOLO) window.groDesktop.update.onUpdated(v => toast('GRO ' + v + ' is ready. Restart GRO in Settings > Updates to use it.'));
