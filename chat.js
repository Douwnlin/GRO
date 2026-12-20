// Chat box + highlighter. The chat is a holder: it prepares a message (with page details and screenshots)
// that you copy into your conversation with Claude. A support agent that translates between you and the
// developer can plug into Mediator.refine() later.
window.GRO_ERRORS = [];
const pushErr = m => { GRO_ERRORS.push(m); if (GRO_ERRORS.length > 8) GRO_ERRORS.shift(); };
window.addEventListener('error', e => pushErr(`${e.message} (${String(e.filename || '').split('/').pop()}:${e.lineno})`));
window.addEventListener('unhandledrejection', e => pushErr('Promise: ' + ((e.reason && e.reason.message) || e.reason)));

const Mediator = { name: '', async refine(text) { return text; } }; // future language-mediator agent

const ChatUI = { open: false, shots: [], sent: {}, busy: false, includeInfo: true, room: null, assets: null, canSend: 'off' };
const SHOT_LIB = 'https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/dist/html-to-image.js';

function describeNode(n) {
  if (!n || !n.tagName) return '';
  const cls = typeof n.className === 'string' && n.className.trim() ? '.' + n.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
  const txt = String(n.innerText || n.value || n.title || '').replace(/\s+/g, ' ').trim().slice(0, 50);
  return `<${n.tagName.toLowerCase()}${n.id ? '#' + n.id : ''}${cls}>` + (txt ? ` "${txt}"` : '');
}

function chatContext() {
  const L = lookFor(App.view);
  return [
    'Page: ' + PAGE_NAMES[App.view],
    `Look: theme ${L.theme}, accent ${L.accent || 'default'}, text ${L.size}, spacing ${L.density}, corners ${L.radius}, font ${L.font}`,
    `Window: ${innerWidth}x${innerHeight}, ${location.protocol === 'file:' ? 'local file' : 'web page'}`,
    `Data: ${S.tasks.length} tasks, ${S.notes.length} notes, ${S.mail.length} mails, ${S.money.items.length} money items`,
    'Recent errors: ' + (GRO_ERRORS.length ? GRO_ERRORS.join(' | ') : 'none')
  ].join('\n');
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
  const ta = el('textarea', { value: text, style: 'position:fixed;left:-9999px' });
  document.body.append(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
  ta.remove(); return ok;
}
async function copyImage(shot) {
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': shot.blob })]); toast('Screenshot copied. Paste it into your chat with Claude.'); }
  catch (e) { toast('Could not copy automatically. Right-click the screenshot and choose Copy image.'); }
}

// ---------- screenshot ----------
let shotLib;
function loadShotLib() {
  if (window.htmlToImage) return Promise.resolve();
  if (!shotLib) shotLib = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = SHOT_LIB; s.onload = res;
    s.onerror = () => { shotLib = null; rej(new Error('Could not load the screenshot tool (are you offline?)')); };
    document.head.append(s);
  });
  return shotLib;
}
// Scrolled containers lose their scroll position in the copy, so shift their children by hand while capturing.
function freezeScroll() {
  const undo = [];
  document.querySelectorAll('body *').forEach(n => {
    if ((n.scrollTop || n.scrollLeft) && !n.closest('#chat,#hl')) {
      [...n.children].forEach(k => { undo.push([k, k.style.transform]); k.style.transform = `translate(${-n.scrollLeft}px,${-n.scrollTop}px)`; });
    }
  });
  return () => undo.forEach(([k, t]) => { k.style.transform = t; });
}
async function capture(rect) {
  await loadShotLib();
  const restore = freezeScroll();
  try {
    const canvas = await htmlToImage.toCanvas(document.body, {
      pixelRatio: 2, width: innerWidth, height: innerHeight, skipFonts: true,
      backgroundColor: getComputedStyle(document.body).backgroundColor,
      filter: n => !(n.tagName === 'SCRIPT' || n.id === 'chat' || n.id === 'hl')
    });
    const k = canvas.width / innerWidth;
    const out = document.createElement('canvas');
    out.width = Math.round(rect.w * k); out.height = Math.round(rect.h * k);
    out.getContext('2d').drawImage(canvas, rect.x * k, rect.y * k, rect.w * k, rect.h * k, 0, 0, out.width, out.height);
    const blob = await new Promise(r => out.toBlob(r, 'image/png'));
    if (!blob) throw new Error('empty image');
    return blob;
  } finally { restore(); }
}

function startHighlight() {
  ChatUI.busy = true; $('#chat').hidden = true;
  const hint = el('div', { class: 'hl-hint' }, 'Drag to select an area · double-click for the whole window · Esc to cancel');
  const box = el('div', { class: 'hl-box' });
  const ov = el('div', { id: 'hl' }, hint, box);
  document.body.append(ov);
  let sx = null, sy = null, rect = null;
  const done = () => { document.removeEventListener('keydown', onKey, true); ov.remove(); ChatUI.busy = false; };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(); renderChat(); } };
  document.addEventListener('keydown', onKey, true);
  const place = e => {
    const x = Math.min(sx, e.clientX), y = Math.min(sy, e.clientY);
    rect = { x, y, w: Math.abs(e.clientX - sx), h: Math.abs(e.clientY - sy) };
    Object.assign(box.style, { display: 'block', left: x + 'px', top: y + 'px', width: rect.w + 'px', height: rect.h + 'px' });
  };
  const shoot = async r => {
    ov.style.pointerEvents = 'none'; hint.textContent = 'Capturing…';
    const area = { ...r };
    ov.style.visibility = 'hidden';
    const target = describeNode(document.elementFromPoint(r.x + r.w / 2, r.y + r.h / 2));
    ov.style.visibility = '';
    try {
      const blob = await capture(r);
      const shot = { id: uid(), blob, url: URL.createObjectURL(blob), area, target, page: App.view, up: ChatUI.assets ? 'pending' : 'none' };
      ChatUI.shots.push(shot); uploadShot(shot);
    } catch (err) { toast('Screenshot failed: ' + err.message); pushErr('Screenshot: ' + err.message); }
    done(); ChatUI.open = true; renderChat();
  };
  ov.onpointerdown = e => { sx = e.clientX; sy = e.clientY; ov.setPointerCapture(e.pointerId); place(e); };
  ov.onpointermove = e => { if (sx !== null) place(e); };
  ov.onpointerup = () => { if (sx === null) return; if (rect && rect.w > 8 && rect.h > 8) shoot(rect); else { sx = null; box.style.display = 'none'; } };
  ov.ondblclick = () => shoot({ x: 0, y: 0, w: innerWidth, h: innerHeight });
}


// ---------- bridge to the viewer's own Claude (only exists on the published page) ----------
const SEND_OK = ['available', 'available_if_opened', 'available_if_summoned'];
function initBridge() {
  if (!window.claude || !window.claude.use) return;
  window.claude.use('room').then(r => { ChatUI.room = r; return r && r.canSendToClaudeSession(); })
    .then(v => { ChatUI.canSend = v || 'off'; renderChat(); }).catch(() => {});
  window.claude.use('assets').then(a => { ChatUI.assets = a; }).catch(() => {});
}
function uploadShot(shot) {
  if (!ChatUI.assets) return;
  ChatUI.assets.upload(shot.blob, { type: 'image/png' })
    .then(r => { shot.assetId = r.id; shot.up = 'done'; renderChat(); })
    .catch(e => { shot.up = 'failed'; pushErr('Upload: ' + (e && (e.code || e.message))); renderChat(); });
}
const cleanStr = (s, max) => String(s == null ? '' : s).replace(/(?![\t\n\r])\p{C}/gu, '').slice(0, max);

// What gets staged in your Claude chat: plain data, at most 4 KiB.
function buildPayload(text, shots) {
  const L = lookFor(App.view);
  const p = { label: 'GRO message', message: cleanStr(text.trim(), 1500), page: PAGE_NAMES[App.view] };
  if (ChatUI.includeInfo) {
    p.look = cleanStr(`theme ${L.theme}, accent ${L.accent || 'default'}, text ${L.size}, spacing ${L.density}, corners ${L.radius}, font ${L.font}`, 160);
    p.window = `${innerWidth}x${innerHeight}`;
    p.counts = { tasks: S.tasks.length, notes: S.notes.length, mails: S.mail.length, moneyItems: S.money.items.length };
    p.errors = GRO_ERRORS.slice(-5).map(e => cleanStr(e, 140));
  }
  if (shots.length) {
    p.screenshots = shots.map(s => ({ assetId: s.assetId || null, area: `${Math.round(s.area.w)}x${Math.round(s.area.h)} at ${Math.round(s.area.x)},${Math.round(s.area.y)}`, page: PAGE_NAMES[s.page], around: cleanStr(s.target, 120) }));
    p.note = 'Each screenshot is an image asset of this artifact: read it with the Artifact tool (action read, path = assetId).';
  }
  while (new TextEncoder().encode(JSON.stringify(p)).length > 3800 && p.message.length > 200) p.message = p.message.slice(0, -200) + '…';
  return p;
}

// Called straight from the click: nothing may be awaited before sendToClaudeSession.
function sendToClaude() {
  const text = S.chat.draft;
  if (!text.trim() && !ChatUI.shots.length) return toast('Write a message or add a screenshot first.');
  if (ChatUI.shots.some(s => s.up === 'pending')) return toast('Screenshots are still uploading. Try again in a moment.');
  const shots = ChatUI.shots.slice();
  const payload = buildPayload(text, shots);
  const deliver = ChatUI.canSend === 'available_if_summoned' ? 'send' : 'stage';
  ChatUI.room.sendToClaudeSession(payload, { deliver, attachPresence: false }).then(r => {
    recordSent(text, shots, 'sent to Claude');
    toast(r.to === 'pane' ? 'Added to your chat with Claude. Press send there.' : 'Sent to your Claude. Check your conversation.');
  }).catch(e => {
    toast(e && e.code === 'claude_unavailable' ? 'No Claude chat is open beside this page. Use Copy message instead.' : 'Could not send: ' + ((e && (e.message || e.code)) || 'unknown error'));
  });
}

// ---------- panel ----------
function toggleChat() { ChatUI.open = !ChatUI.open; renderChat(true); }

function shotLines(shots) {
  return shots.map((s, i) => `Screenshot ${i + 1}: ${Math.round(s.area.w)}x${Math.round(s.area.h)} area at (${Math.round(s.area.x)}, ${Math.round(s.area.y)}) on ${PAGE_NAMES[s.page]}${s.target ? ', around ' + s.target : ''}`);
}

function recordSent(text, shots, how) {
  const id = uid();
  S.chat.thread.push({ id, at: Date.now(), text: text.trim(), page: App.view, shots: shots.length, how });
  if (S.chat.thread.length > 40) S.chat.thread.shift();
  ChatUI.sent[id] = shots; ChatUI.shots = []; S.chat.draft = '';
  save(); renderChat();
}

async function copyChat(text) {
  const shots = ChatUI.shots.slice();
  const parts = ['GRO message', '---', await Mediator.refine(text.trim()), '---'];
  if (ChatUI.includeInfo) parts.push(chatContext());
  if (shots.length) parts.push(...shotLines(shots), '(I will paste the screenshot separately.)');
  const ok = await copyText(parts.join('\n'));
  recordSent(text, shots, ok ? 'copied' : 'not copied');
  toast(ok ? 'Message copied. Paste it into your chat with Claude.' : 'Could not copy automatically. Select the text in the message and copy it.');
}

function renderChat(focus) {
  const c = $('#chat'); if (!c) return;
  c.hidden = !ChatUI.open; if (!ChatUI.open) return;
  const ta = el('textarea', { rows: 4, placeholder: 'Describe what you see or what you want changed…', value: S.chat.draft, oninput: e => { S.chat.draft = e.target.value; save(); } });
  const canSend = () => S.chat.draft.trim() || ChatUI.shots.length;
  const linked = !!ChatUI.room && SEND_OK.includes(ChatUI.canSend);
  const copyBtn = el('button', { class: linked ? '' : 'primary', onclick: () => { if (!canSend()) return toast('Write a message or add a screenshot first.'); copyChat(S.chat.draft); } }, 'Copy message');
  const sendBtn = linked ? el('button', { class: 'primary', onclick: sendToClaude }, 'Send to Claude') : null;
  if (ChatUI.room) ChatUI.room.canSendToClaudeSession().then(v => { if (v !== ChatUI.canSend) { ChatUI.canSend = v; renderChat(); } }).catch(() => {});
  const thumb = (shot, removable) => el('div', { class: 'shot' }, el('img', { src: shot.url, alt: 'Screenshot' }),
    el('div', {}, el('button', { class: 'ghost', onclick: () => copyImage(shot) }, 'Copy image'), shot.up === 'pending' ? el('small', {}, 'Uploading…') : shot.up === 'failed' ? el('small', {}, 'Upload failed') : null,
      removable ? el('button', { class: 'ghost', onclick: () => { URL.revokeObjectURL(shot.url); ChatUI.shots = ChatUI.shots.filter(x => x !== shot); renderChat(); } }, 'Remove') : null));
  fill(c,
    el('div', { class: 'chat-head' }, el('div', {}, el('b', {}, 'Message to Claude'), el('small', {}, linked ? 'Connected to your Claude chat' : 'Not connected to a Claude chat here: use Copy message'), el('small', {}, Mediator.name ? 'Agent: ' + Mediator.name : 'Support agent: not connected yet')),
      el('button', { class: 'ghost', title: 'Close', onclick: () => { ChatUI.open = false; renderChat(); } }, '✕')),
    el('div', { class: 'chat-thread', id: 'chatthread' },
      S.chat.thread.length ? S.chat.thread.map(m => el('div', { class: 'bubble' },
        el('div', {}, m.text || '(screenshot only)'),
        (ChatUI.sent[m.id] || []).map(s => thumb(s, false)),
        el('small', {}, `${PAGE_NAMES[m.page]} · ${new Date(m.at).toLocaleTimeString(LC(), { hour: '2-digit', minute: '2-digit', hour12: false })} · ${m.how || (m.copied ? 'copied' : 'not copied')}${m.shots && !(ChatUI.sent[m.id] || []).length ? ` · ${m.shots} screenshot${m.shots > 1 ? 's' : ''} (not kept)` : ''}`)))
        : el('p', { class: 'hint' }, 'Write a message, add a screenshot of the part you mean, then copy it into your chat with Claude. Messages stay in this box.')),
    ChatUI.shots.length ? el('div', { class: 'chat-shots' }, ChatUI.shots.map(s => thumb(s, true))) : null,
    ta,
    el('div', { class: 'chat-tools' },
      el('button', { onclick: startHighlight, title: 'Select an area to screenshot' }, '▭ Highlight area'),
      el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: ChatUI.includeInfo, onchange: e => { ChatUI.includeInfo = e.target.checked; } }), 'Include page details'),
      el('span', { class: 'grow' }), copyBtn, sendBtn));
  const th = $('#chatthread'); if (th) th.scrollTop = th.scrollHeight;
  if (focus) ta.focus();
}
{ const c = document.createElement('div'); c.id = 'chat'; c.hidden = true; document.body.append(c); }
initBridge(); // plain DOM: this file loads before store.js
