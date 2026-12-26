// Notes page: Google Keep-style cards. Text or checklist, colours, pin. Only a + button and a trash button (kept 30 days).
const NoteUI = { tab: 'notes', searching: false, q: '' };
const NCOLORS = ['', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple'];
const blankNote = () => ({ title: '', body: '', items: null, color: '', pinned: false });
const noteText = n => [n.title, n.body, ...(n.items || []).map(i => i.t)].join(' ').toLowerCase();

function finalizeNote(n) {
  const out = { ...n, title: n.title.trim(), body: n.body.trim() };
  if (out.items) { out.items = out.items.filter(i => i.t.trim()); if (!out.items.length) out.items = null; }
  return out;
}
const noteEmpty = n => { const f = finalizeNote(n); return !f.title && !f.body && !f.items; };

function checklistEditor(n) {
  const box = el('div', { class: 'cl' });
  const draw = focusIdx => {
    box.replaceChildren(...n.items.map((it, i) => el('div', { class: 'cl-row' + (it.done ? ' done' : '') },
      el('input', { type: 'checkbox', checked: it.done, onchange: e => { it.done = e.target.checked; draw(); } }),
      el('input', { class: 'cl-t', value: it.t, oninput: e => { it.t = e.target.value; }, onkeydown: e => {
        if (e.key === 'Enter') { e.preventDefault(); n.items.splice(i + 1, 0, { t: '', done: false }); draw(i + 1); }
        else if (e.key === 'Backspace' && !it.t && n.items.length > 1) { e.preventDefault(); n.items.splice(i, 1); draw(Math.max(0, i - 1)); }
      } }),
      el('button', { class: 'ghost', title: 'Remove', onclick: () => { n.items.splice(i, 1); draw(); } }, '×'))),
      el('div', { class: 'cl-row add' }, el('span', { class: 'plus' }, plus()),
        el('input', { class: 'cl-t', placeholder: 'List item', onfocus: () => { n.items.push({ t: '', done: false }); draw(n.items.length - 1); } })));
    if (focusIdx != null) { const ins = box.querySelectorAll('input.cl-t'); if (ins[focusIdx]) ins[focusIdx].focus(); }
  };
  draw();
  return box;
}

// Title + text/checklist body + colour/checklist/pin toolbar, shared by the "take a note" box and the edit dialog.
function noteEditor(n, onRedraw, big) {
  const wrap = el('div', { class: 'ne nc-' + n.color });
  const limits = () => ({ min: big ? 260 : 160, max: Math.round(innerHeight * (big ? 0.7 : 0.5)) });
  // Grow with the text up to the maximum, never shrink what the user stretched.
  const grow = t => { const { max } = limits(); if (t.scrollHeight > t.clientHeight && t.clientHeight < max) t.style.height = Math.min(t.scrollHeight + 2, max) + 'px'; };
  const draw = () => {
    const prevH = (wrap.querySelector('.ne-body') || {}).style && wrap.querySelector('.ne-body').style.height;
    wrap.className = 'ne nc-' + n.color;
    wrap.replaceChildren(
      el('input', { class: 'ne-title', placeholder: 'Title', value: n.title, oninput: e => { n.title = e.target.value; } }),
      n.items ? checklistEditor(n) : el('textarea', { class: 'ne-body', rows: 4, placeholder: 'Take a note…', value: n.body, oninput: e => { n.body = e.target.value; grow(e.target); } }),
      el('div', { class: 'ne-tools' },
        NCOLORS.map(c => el('button', { class: 'cdot nc-' + c + (n.color === c ? ' on' : ''), title: c || 'Default', onclick: () => { n.color = c; draw(); } })),
        el('button', { class: 'ghost', onclick: () => {
          if (n.items) { n.body = n.items.map(i => i.t).join('\n'); n.items = null; }
          else { n.items = n.body.split('\n').filter(l => l.trim()).map(t => ({ t, done: false })); if (!n.items.length) n.items = [{ t: '', done: false }]; n.body = ''; }
          draw();
        } }, n.items ? 'Plain text' : 'Checklist'),
        el('button', { class: 'ghost', onclick: () => { n.pinned = !n.pinned; draw(); } }, n.pinned ? 'Unpin' : 'Pin'),
        onRedraw ? onRedraw(wrap) : null));
    // Open at a size that shows the whole note (within the limits), or keep the size the user chose.
    requestAnimationFrame(() => {
      const t = wrap.querySelector('.ne-body'); if (!t) return;
      const { min, max } = limits();
      if (prevH) { t.style.height = prevH; return; }
      t.style.height = 'auto'; t.style.height = Math.min(Math.max(t.scrollHeight + 2, min), max) + 'px';
    });
  };
  draw();
  return wrap;
}

function noteCard(n) {
  const act = (label, title, fn) => el('button', { class: 'ghost', title, onclick: e => { e.stopPropagation(); fn(); } }, label);
  const tools = NoteUI.tab === 'trash'
    ? [act('Restore', 'Restore', () => { n.trashed = false; n.trashedAt = 0; commit(); }), act('Delete forever', 'Delete forever', () => { S.notes = S.notes.filter(x => x !== n); commit(); })]
    : [act(n.pinned ? 'Unpin' : 'Pin', 'Pin', () => { n.pinned = !n.pinned; commit(); }),
       act('Delete', 'Move to trash', () => { n.trashed = true; n.trashedAt = Date.now(); n.pinned = false; commit(); toast('Note moved to trash', 'Undo', () => { n.trashed = false; n.trashedAt = 0; commit(); }); })];
  const items = n.items || [];
  const openItems = items.filter(i => !i.done), doneItems = items.filter(i => i.done);
  return el('article', { class: 'card note nc-' + n.color, onclick: () => NoteUI.tab !== 'trash' && openNote(n) },
    n.title ? el('h3', {}, n.title) : null,
    n.items ? [openItems.slice(0, 8).map(i => el('div', { class: 'ci' }, '☐ ' + i.t)), openItems.length > 8 ? el('small', {}, `+${openItems.length - 8} more`) : null,
      doneItems.length ? el('small', {}, `✓ ${doneItems.length} completed`) : null] : el('p', {}, n.body),
    el('div', { class: 'ntools' }, tools));
}

function newNote() { openNote({ id: uid(), ...blankNote(), trashed: false, created: Date.now() }, true); }

function openNote(note, isNew) {
  const n = JSON.parse(JSON.stringify(note));
  let skip = false;
  $('#dlg').classList.add('note-open');
  modal(close => el('div', { class: 'dlg-body note-dlg' }, noteEditor(n, () => [
    el('span', { class: 'grow' }),
    el('button', { class: 'ghost', onclick: () => { skip = true; if (!isNew) { note.trashed = true; note.trashedAt = Date.now(); } close(); commit(); } }, 'Delete'),
    el('button', { class: 'primary', onclick: close }, 'Done')], true)),
  () => { $('#dlg').classList.remove('note-open'); if (skip) return; const f = finalizeNote(n); if (noteEmpty(n)) { if (!isNew) S.notes = S.notes.filter(x => x !== note); } else { Object.assign(note, f); if (isNew) S.notes.push(note); } commit(); });
}

Views.notes = {
  render(root) {
    S.notes = S.notes.filter(n => !n.trashed || n.trashedAt > Date.now() - 30 * 864e5); // 30 days, then gone
    const inTrash = NoteUI.tab === 'trash', trashCount = S.notes.filter(n => n.trashed).length;
    // Three equal round buttons in one row above the notes: new note, search, trash.
    const q = (NoteUI.q || '').toLowerCase();
    const searchBox = NoteUI.searching ? el('input', { class: 'nsearch', type: 'search', placeholder: 'Search notes', value: NoteUI.q || '', oninput: e => {
      NoteUI.q = e.target.value; const pos = e.target.selectionStart; App.render(); const i = $('.nsearch'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } },
      onkeydown: e => { if (e.key === 'Escape') { NoteUI.searching = false; NoteUI.q = ''; commit(); } } }) : null;
    const rb = (cls, title, onclick, ...kids) => el('button', { class: 'newnote ' + cls, title, 'aria-label': title, onclick }, ...kids);
    const bar = el('div', { class: 'nbar' },
      rb('plus', 'New note', () => { NoteUI.tab = 'notes'; newNote(); }, plus()),
      rb('searchbtn' + (NoteUI.searching ? ' on' : ''), 'Search notes', () => { NoteUI.searching = !NoteUI.searching; if (!NoteUI.searching) NoteUI.q = ''; commit(); if (NoteUI.searching) setTimeout(() => { const i = $('.nsearch'); if (i) i.focus(); }); }, icon('search')),
      rb('trashbtn' + (inTrash ? ' on' : ''), inTrash ? 'Back to notes' : 'Trash: deleted notes from the last 30 days', () => { NoteUI.tab = inTrash ? 'notes' : 'trash'; commit(); },
        icon('trash'), trashCount && !inTrash ? el('small', {}, String(trashCount)) : null),
      searchBox,
      inTrash ? el('span', { class: 'hint' }, 'Deleted notes are kept for 30 days.') : null,
      inTrash && trashCount ? el('button', { class: 'danger small', onclick: () => { S.notes = S.notes.filter(n => !n.trashed); commit(); } }, 'Empty trash') : null);
    const list = S.notes.filter(n => (inTrash ? n.trashed : !n.trashed) && (!q || noteText(n).includes(q))).sort((a, b) => noteOrd(a) - noteOrd(b));
    const pinned = list.filter(n => n.pinned), rest = list.filter(n => !n.pinned);
    const grid = el('div', { class: 'ngrid' },
      pinned.length ? noteColumns(pinned, !inTrash && !q) : null,
      rest.length ? noteColumns(rest, !inTrash && !q) : null,
      !list.length ? el('p', { class: 'empty' }, inTrash ? 'Trash is empty.' : 'No notes yet. Press + to add one.') : null);
    root.replaceChildren(el('div', { class: 'notes' }, el('div', { class: 'ncol', style: `--ncol:${{ small: '180px', default: '230px', large: '300px' }[X('notes', 'cardSize', 'default')]}` }, bar, grid)));
    layoutNotes();
  }
};

// Columns that notes snap into. A note remembers its column for each column count (phone and desktop keep their own
// layouts) and one shared order. New notes have neither, so they land first.
const noteOrd = n => n.ord ?? -n.created;
function noteColumns(list, movable) { const box = el('div', { class: 'ncols' }); box.notes = list; box.movable = movable; return box; }
const noteColCount = box => { const w = { small: 180, default: 230, large: 300 }[X('notes', 'cardSize', 'default')] || 230; return Math.max(1, Math.floor((box.clientWidth + 14) / (w + 14))); };
function layoutNotes() {
  document.querySelectorAll('.ncols').forEach(box => {
    const k = noteColCount(box), cols = Array.from({ length: k }, () => el('div', { class: 'ncolumn' }));
    box.count = k; box.replaceChildren(...cols);
    box.notes.forEach(n => {
      const saved = n.cols && n.cols[k];
      const col = saved != null && cols[saved] ? cols[saved] : cols.reduce((a, b) => (b.offsetHeight < a.offsetHeight ? b : a));
      const card = noteCard(n); card.note = n; col.append(card);
      if (box.movable) card.addEventListener('pointerdown', e => dragNote(e, card, box));
    });
  });
}
window.addEventListener('resize', () => { if ([...document.querySelectorAll('.ncols')].some(b => b.count !== noteColCount(b))) layoutNotes(); });

// Drag with the mouse, or press and hold on touch. The dashed outline shows where the note will snap.
function dragNote(start, card, box) {
  if (start.button || start.target.closest('button, input, a')) return;
  const touch = start.pointerType === 'touch', r = card.getBoundingClientRect(), dx = start.clientX - r.left, dy = start.clientY - r.top;
  let ghost = null, x = start.clientX, y = start.clientY;
  const stopScroll = e => { if (ghost) e.preventDefault(); };
  const lift = () => {
    if (!card.isConnected) return;
    ghost = card.cloneNode(true); ghost.classList.add('note-ghost'); ghost.style.width = r.width + 'px';
    card.classList.add('note-slot'); document.body.append(ghost); place();
  };
  const hold = touch ? setTimeout(lift, 300) : null;
  const place = () => {
    ghost.style.left = x - dx + 'px'; ghost.style.top = y - dy + 'px';
    const cols = [...box.children]; if (!cols.length) return;
    const dist = c => { const b = c.getBoundingClientRect(); return Math.abs(x - (b.left + b.width / 2)); };
    const col = cols.reduce((a, b) => (dist(b) < dist(a) ? b : a));
    const next = [...col.children].filter(c => c !== card).find(c => { const b = c.getBoundingClientRect(); return y < b.top + b.height / 2; }) || null;
    if (card.parentNode !== col || card.nextElementSibling !== next) col.insertBefore(card, next);
  };
  const move = e => {
    x = e.clientX; y = e.clientY;
    if (!ghost) {
      if (Math.hypot(x - start.clientX, y - start.clientY) < (touch ? 8 : 6)) return;
      if (touch) return end(); // the finger is scrolling
      lift();
    }
    if (ghost) place();
    const sc = box.closest('.ncol'), b = sc && sc.getBoundingClientRect();
    if (ghost && b) { if (y > b.bottom - 50) sc.scrollTop += 14; else if (y < b.top + 50) sc.scrollTop -= 14; }
  };
  const end = e => {
    clearTimeout(hold);
    removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); removeEventListener('touchmove', stopScroll);
    if (!ghost) return;
    ghost.remove(); card.classList.remove('note-slot');
    const swallow = ev => { ev.stopPropagation(); ev.preventDefault(); }; addEventListener('click', swallow, true); setTimeout(() => removeEventListener('click', swallow, true), 50);
    if (!box.isConnected || (e && e.type === 'pointercancel')) return App.render();
    const k = box.children.length;
    [...box.children].forEach((col, c) => [...col.children].forEach((el2, row) => { const n = el2.note; n.cols = { ...n.cols, [k]: c }; n.ord = row * k + c; }));
    commit();
  };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end); addEventListener('touchmove', stopScroll, { passive: false });
}
