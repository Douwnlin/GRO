// Anna (AN.A.I): temporary interface for a future web of agents. No LLM is connected yet.
// Requests are routed to an agent by simple keywords and only acted on after you confirm.
const DEFAULT_AGENTS = () => [
  { id: 'tasks', name: 'Tasks', enabled: true, role: 'Creates and tidies tasks, sets dates, durations and repeats.', instructions: '' },
  { id: 'calendar', name: 'Calendar', enabled: true, role: 'Places timed tasks on the day and proposes re-plans.', instructions: '' },
  { id: 'mail', name: 'Mail', enabled: true, role: 'Reads and drafts email, turns messages into tasks.', instructions: '' },
  { id: 'notes', name: 'Notes', enabled: true, role: 'Captures ideas and keeps notes tidy.', instructions: '' },
  { id: 'money', name: 'Money', enabled: true, role: 'Tracks income, bills and the forecast.', instructions: '' },
  { id: 'mediator', name: 'Language mediator', enabled: false, role: 'Rewrites and translates messages so they land the way you mean them.', instructions: '' }
];
const AnnaUI = { sel: '', open: false, draft: '', lit: '', litAt: 0, listening: false, rec: null };

function anna() {
  S.anna = S.anna || {};
  const a = S.anna;
  a.name = a.name || 'Anna'; a.autonomy = a.autonomy || 'ask';
  a.agents = a.agents && a.agents.length ? a.agents : DEFAULT_AGENTS();
  a.llm = Object.assign({ provider: 'none', model: '' }, a.llm);
  a.voice = Object.assign({ link: '', lang: 'en-US', autoSend: false }, a.voice);
  a.log = a.log || [];
  a.agents.forEach((g, i) => { const d = AGENT_DEFAULTS[g.id] || {}; if (!g.priority) g.priority = d.priority || 3; if (!g.color) g.color = d.color || ['#e2d04a', '#4ae2e2', '#e24ab5', '#9ae24a'][i % 4]; if (!g.pace) g.pace = 1; });
  return a;
}
// Only https links on elevenlabs.io / elevenlabs.ai are accepted as the voice link.
function voiceLinkOk(s) {
  try { const u = new URL(s); return u.protocol === 'https:' && /(^|\.)elevenlabs\.(io|ai)$/.test(u.hostname); } catch (e) { return false; }
}
const KEYWORDS = {
  mail: /\b(e-?mail|mail|reply|inbox|send (a )?message)\b/i, notes: /\b(note|write down|remember|idea|jot)\b/i,
  money: /\b(pay|bill|rent|budget|subscription|invoice|salary|income|€|\$|money)\b/i,
  calendar: /\b(schedule|meeting|appointment|calendar|at \d{1,2}(:\d{2})?\s?(am|pm)?|\d{1,2}:\d{2})\b/i,
  tasks: /\b(task|todo|to-do|remind|call|buy|finish|submit|do)\b/i
};
function routeRequest(text) {
  const a = anna(), on = a.agents.filter(x => x.enabled).map(x => x.id);
  const hit = Object.keys(KEYWORDS).find(k => on.includes(k) && KEYWORDS[k].test(text));
  return hit || (on.includes('tasks') ? 'tasks' : on[0] || '');
}
function submitRequest(text) {
  text = text.trim(); if (!text) return;
  const agent = routeRequest(text), a = anna();
  a.log.unshift({ id: uid(), text, agent, at: Date.now(), status: agent ? 'proposed' : 'unrouted' });
  a.log = a.log.slice(0, 40); AnnaUI.lit = agent; AnnaUI.litAt = Date.now(); commit();
}
function confirmRequest(r) {
  if (r.agent === 'tasks' || r.agent === 'calendar') { const t = addTaskFromText(r.text); if (t) toast('Task added: ' + t.title); }
  else if (r.agent === 'notes') { S.notes.push({ id: uid(), title: '', body: r.text, items: null, color: '', pinned: false, trashed: false, created: Date.now() }); toast('Note added'); }
  else toast('The ' + agentName(r.agent) + ' agent is not connected yet, so nothing was done.');
  r.status = r.agent === 'tasks' || r.agent === 'calendar' || r.agent === 'notes' ? 'done' : 'noted'; commit();
}
const agentName = id => (anna().agents.find(x => x.id === id) || { name: 'Anna' }).name;

// ---- voice ----
function toggleListening(input) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return toast('Voice dictation is not available in this browser. Typing and your ElevenLabs link still work.');
  if (AnnaUI.listening && AnnaUI.rec) { AnnaUI.rec.stop(); return; }
  const rec = new SR(); AnnaUI.rec = rec; rec.lang = anna().voice.lang || 'en-US'; rec.interimResults = true; rec.continuous = false;
  rec.onresult = e => { input.value = AnnaUI.draft = [...e.results].map(r => r[0].transcript).join(' '); };
  rec.onerror = e => toast(e.error === 'not-allowed' ? 'Microphone permission was refused.' : 'Voice input stopped: ' + e.error);
  rec.onend = () => { AnnaUI.listening = false; const b = $('#annamic'); if (b) b.classList.remove('on'); if (anna().voice.autoSend && input.value.trim()) { submitRequest(input.value); } };
  AnnaUI.listening = true; const b = $('#annamic'); if (b) b.classList.add('on');
  try { rec.start(); } catch (e) { AnnaUI.listening = false; }
}

// ---- the galaxy: Anna is the sun, agents are planets (plain canvas, no libraries) ----
const RINGS = [0, 110, 165, 220, 275, 330];
const AGENT_DEFAULTS = { tasks: { priority: 1, color: '#4a90e2' }, calendar: { priority: 2, color: '#e2a04a' }, mail: { priority: 3, color: '#e24a6f' },
  notes: { priority: 4, color: '#8ae24a' }, money: { priority: 4, color: '#4ae2b5' }, mediator: { priority: 5, color: '#a04ae2' } };
const Galaxy = { yaw: 0.6, pitch: 0.5, zoom: 1, planets: {}, stars: null, dust: null, raf: 0, drag: null, hits: [], t0: performance.now(), gt: 0, last: 0 };

function seedRand(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
function galaxyInit() {
  if (Galaxy.stars) return;
  const r = seedRand(42), gauss = () => (r() + r() + r() + r() - 2) / 2;
  Galaxy.stars = Array.from({ length: 520 }, () => { const u = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - u * u); return { x: s * Math.cos(a), y: u, z: s * Math.sin(a), size: 0.4 + r() * 1.3, tw: r() * 6 }; });
  const arms = 3; Galaxy.dust = [];
  for (let i = 0; i < 2600; i++) {
    const rad = 140 + Math.pow(r(), 0.8) * 820, arm = i % arms, th = rad * 0.0052 + arm * (Math.PI * 2 / arms) + gauss() * (0.32 + rad / 3500);
    const heat = Math.min(1, rad / 960), hue = 30 + heat * 220 + gauss() * 22;
    Galaxy.dust.push({ rad, th, y: gauss() * (26 - heat * 14), size: 0.7 + r() * 1.6, col: `hsla(${hue},${70 + heat * 25}%,${70 - heat * 12}%,` });
  }
}
function shade(hex, amt) { const n = parseInt(hex.slice(1), 16), f = c => Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt)); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }
const agentCount = id => ({ tasks: S.tasks.filter(t => !t.done).length, calendar: S.tasks.filter(t => t.time && t.due === today()).length,
  mail: (S.mail || []).filter(m => m.folder === 'inbox' && !m.read).length, notes: S.notes.filter(n => !n.trashed).length, money: S.money.items.length }[id] || 0);
const agentStat = id => ({ tasks: agentCount(id) + ' open tasks', calendar: agentCount(id) + ' timed today', mail: agentCount(id) + ' unread', notes: agentCount(id) + ' notes', money: agentCount(id) + ' items' }[id] || 'No data yet');

function project(x, y, z, W, H) {
  const cy = Math.cos(Galaxy.yaw), sy = Math.sin(Galaxy.yaw), cp = Math.cos(Galaxy.pitch), sp = Math.sin(Galaxy.pitch);
  const x1 = x * cy - z * sy, z1 = x * sy + z * cy, y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
  const k = (1100 / (1100 - z2)) * Galaxy.zoom * Math.min(1, Math.min(W, H) / 640 + 0.35);
  return { x: (Galaxy.cx || W / 2) + x1 * k, y: H / 2 - y1 * k, k, z: z2 };
}

function startGalaxy(cv, getW) {
  cancelAnimationFrame(Galaxy.raf); galaxyInit();
  const ctx = cv.getContext('2d'), reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frame = now => {
    if (!cv.isConnected) return;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const dt = Math.min(0.05, (now - (Galaxy.last || now)) / 1000); Galaxy.last = now; const sp = reduce ? 0.15 : 1; Galaxy.gt += dt * 0.02 * sp;
    const a = anna(), time = now / 1000, tcx = AnnaUI.sel && W > 900 ? (W - 320) / 2 : W / 2; // keep the galaxy clear of the open panel
    Galaxy.cx = (Galaxy.cx || tcx) + (tcx - (Galaxy.cx || tcx)) * Math.min(1, dt * 6);
    // space
    const bg = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.75); bg.addColorStop(0, '#10143a'); bg.addColorStop(0.5, '#080a22'); bg.addColorStop(1, '#02030a');
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const cy = Math.cos(Galaxy.yaw), sy = Math.sin(Galaxy.yaw), R = Math.max(W, H) * 0.7;
    Galaxy.stars.forEach(s => { const x1 = s.x * cy - s.z * sy; ctx.globalAlpha = 0.45 + 0.4 * Math.sin(time * 1.3 + s.tw) * sp; ctx.fillStyle = '#fff'; ctx.fillRect(W / 2 + x1 * R, H / 2 - s.y * R, s.size, s.size); });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'lighter';
    Galaxy.dust.forEach(d => { const th = d.th + Galaxy.gt * (1.6 - d.rad / 700), p = project(Math.cos(th) * d.rad, d.y, Math.sin(th) * d.rad, W, H); ctx.fillStyle = d.col + (0.35 + 0.25 * Math.min(1, p.k)) + ')'; const s = d.size * Math.max(0.6, p.k); ctx.fillRect(p.x, p.y, s, s); });
    ctx.globalCompositeOperation = 'source-over';
    // orbit rings
    const selG = a.agents.find(g => g.id === AnnaUI.sel);
    for (let i = 1; i <= 5; i++) {
      ctx.beginPath();
      for (let s = 0; s <= 72; s++) { const th = (s / 72) * Math.PI * 2, p = project(Math.cos(th) * RINGS[i], 0, Math.sin(th) * RINGS[i], W, H); s ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }
      ctx.strokeStyle = selG && selG.priority === i ? 'rgba(160,190,255,.55)' : 'rgba(150,170,255,.16)'; ctx.lineWidth = 1; ctx.setLineDash([3, 7]); ctx.stroke(); ctx.setLineDash([]);
    }
    // bodies
    const sun = project(0, 0, 0, W, H), bodies = [{ sun: true, z: sun.z }];
    a.agents.forEach((g, i) => {
      const pl = Galaxy.planets[g.id] || (Galaxy.planets[g.id] = { angle: (i / a.agents.length) * Math.PI * 2 + 0.4, dist: RINGS[g.priority || 3] });
      const target = RINGS[Math.max(1, Math.min(5, g.priority || 3))];
      if (!pl.dragging) pl.dist += (target - pl.dist) * Math.min(1, dt * 3);
      if (!pl.dragging) pl.angle += dt * 0.32 * (g.pace || 1) * (g.enabled ? 1 : 0.25) * sp * Math.pow(110 / Math.max(60, pl.dist), 1.1);
      const p = project(Math.cos(pl.angle) * pl.dist, 0, Math.sin(pl.angle) * pl.dist, W, H);
      bodies.push({ g, pl, p, z: p.z, r: (12 + Math.min(14, Math.sqrt(agentCount(g.id)) * 2.2)) });
    });
    bodies.sort((x, y) => x.z - y.z); Galaxy.hits = [];
    const lit = AnnaUI.litAt && now > 0 && Date.now() - AnnaUI.litAt < 1800 ? AnnaUI.lit : '';
    bodies.forEach(b => {
      if (b.sun) {
        const pulse = 1 + (reduce ? 0 : 0.04 * Math.sin(time * 2)), k = sun.k * pulse;
        let g = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, 150 * k); g.addColorStop(0, 'rgba(255,214,120,.55)'); g.addColorStop(0.35, 'rgba(255,150,60,.18)'); g.addColorStop(1, 'rgba(255,120,40,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sun.x, sun.y, 150 * k, 0, 7); ctx.fill();
        g = ctx.createRadialGradient(sun.x - 8 * k, sun.y - 8 * k, 2, sun.x, sun.y, 36 * k); g.addColorStop(0, '#fffbe0'); g.addColorStop(0.5, '#ffc04a'); g.addColorStop(1, '#ff7a22');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sun.x, sun.y, 36 * k, 0, 7); ctx.fill();
        ctx.fillStyle = '#3a1a00'; ctx.font = `800 ${Math.round(13 * Math.max(0.8, k))}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(a.name.toUpperCase(), sun.x, sun.y);
        Galaxy.hits.push({ id: 'sun', x: sun.x, y: sun.y, r: 38 * k });
        return;
      }
      const { g, p } = b, r = b.r * p.k, off = !g.enabled, col = off ? '#6b7088' : (g.color || '#4a90e2');
      let dx = sun.x - p.x, dy = sun.y - p.y; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
      ctx.globalAlpha = off ? 0.55 : 1;
      if (!off) { const gl = ctx.createRadialGradient(p.x, p.y, r * 0.8, p.x, p.y, r * 2.2); gl.addColorStop(0, col + '55'); gl.addColorStop(1, col + '00'); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.2, 0, 7); ctx.fill(); }
      const gr = ctx.createRadialGradient(p.x + dx * r * 0.4, p.y + dy * r * 0.4, r * 0.1, p.x, p.y, r); gr.addColorStop(0, shade(col, 0.6)); gr.addColorStop(0.55, col); gr.addColorStop(1, shade(col, -0.65));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
      if (AnnaUI.sel === g.id || lit === g.id) { ctx.strokeStyle = lit === g.id ? '#ffe9a8' : '#cfe0ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, r + 5 + (lit === g.id ? 3 * Math.sin(time * 8) : 0), 0, 7); ctx.stroke(); }
      ctx.globalAlpha = 1; ctx.fillStyle = off ? '#8d93b0' : '#eef1ff'; ctx.font = `600 ${Math.round(12 * Math.max(0.85, Math.min(1.3, p.k)))}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(g.name, p.x, p.y + r + 6);
      Galaxy.hits.push({ id: g.id, x: p.x, y: p.y, r: r + 6 });
    });
    // a request travelling from the sun to the agent it was given to
    if (lit) { const b = bodies.find(x => x.g && x.g.id === lit), f = (Date.now() - AnnaUI.litAt) / 1200; if (b && f < 1) { const x = sun.x + (b.p.x - sun.x) * f, y = sun.y + (b.p.y - sun.y) * f;
      ctx.strokeStyle = 'rgba(255,230,160,.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sun.x, sun.y); ctx.lineTo(x, y); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill(); } }
    Galaxy.raf = requestAnimationFrame(frame);
  };
  Galaxy.raf = requestAnimationFrame(frame);
}
function galaxyPointer(cv, onSelect, onSun, onMoved) {
  const pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (cv.clientWidth / r.width), y: (e.clientY - r.top) * (cv.clientHeight / r.height) }; };
  const hit = p => Galaxy.hits.slice().reverse().find(h => Math.hypot(h.x - p.x, h.y - p.y) <= h.r);
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); const p = pos(e), h = hit(p);
    Galaxy.drag = { id: h ? h.id : '', sx: p.x, sy: p.y, moved: false, yaw: Galaxy.yaw, pitch: Galaxy.pitch }; cv.classList.add('grab'); };
  cv.onpointermove = e => { const p = pos(e), d = Galaxy.drag;
    if (!d) { const h = hit(p); cv.style.cursor = h ? 'pointer' : 'grab'; return; }
    if (!d.moved && Math.hypot(p.x - d.sx, p.y - d.sy) > 4) d.moved = true; if (!d.moved) return;
    if (d.id && d.id !== 'sun') { // drag a planet in or out to change its orbit (priority)
      const pl = Galaxy.planets[d.id]; pl.dragging = true; const W = cv.clientWidth, H = cv.clientHeight; let best = 1e9, br = pl.dist;
      for (let r = 50; r <= 420; r += 4) { const q = project(Math.cos(pl.angle) * r, 0, Math.sin(pl.angle) * r, W, H), dd = Math.hypot(q.x - p.x, q.y - p.y); if (dd < best) { best = dd; br = r; } }
      pl.dist = br;
    } else if (!d.id || d.id === 'sun') { Galaxy.yaw = d.yaw + (p.x - d.sx) * 0.006; Galaxy.pitch = Math.max(0.05, Math.min(1.45, d.pitch + (p.y - d.sy) * 0.005)); } };
  cv.onpointerup = e => { const d = Galaxy.drag; Galaxy.drag = null; cv.classList.remove('grab'); if (!d) return;
    if (d.id && d.id !== 'sun') { const pl = Galaxy.planets[d.id]; pl.dragging = false;
      if (d.moved) { const g = anna().agents.find(x => x.id === d.id); let bi = 1; for (let i = 2; i <= 5; i++) if (Math.abs(RINGS[i] - pl.dist) < Math.abs(RINGS[bi] - pl.dist)) bi = i; g.priority = bi; save(); onMoved(d.id); } else onSelect(d.id); }
    else if (!d.moved && d.id === 'sun') onSun(); };
  cv.onwheel = e => { e.preventDefault(); Galaxy.zoom = Math.max(0.45, Math.min(2.6, Galaxy.zoom * Math.exp(-e.deltaY * 0.0012))); };
  cv.onkeydown = e => { const k = { ArrowLeft: () => Galaxy.yaw -= 0.1, ArrowRight: () => Galaxy.yaw += 0.1, ArrowUp: () => Galaxy.pitch = Math.max(0.05, Galaxy.pitch - 0.08), ArrowDown: () => Galaxy.pitch = Math.min(1.45, Galaxy.pitch + 0.08),
    '+': () => Galaxy.zoom = Math.min(2.6, Galaxy.zoom * 1.1), '=': () => Galaxy.zoom = Math.min(2.6, Galaxy.zoom * 1.1), '-': () => Galaxy.zoom = Math.max(0.45, Galaxy.zoom / 1.1) }[e.key]; if (k) { e.preventDefault(); k(); } };
}
function optimizeLayout() {
  const a = anna(), use = g => a.log.filter(r => r.agent === g.id).length * 3 + agentCount(g.id), on = a.agents.filter(g => g.enabled).sort((x, y) => use(y) - use(x));
  on.forEach((g, i) => { g.priority = Math.min(5, 1 + Math.floor(i * 5 / Math.max(on.length, 1))); }); a.agents.filter(g => !g.enabled).forEach(g => { g.priority = 5; });
  save(); toast('Busiest agents moved closer to ' + a.name + '.');
}

Views.anna = {
  render(root) {
    const a = anna();
    const send = () => { const v = input.value; AnnaUI.draft = ''; if (v.trim()) submitRequest(v); else setOpen(false); };
    const input = el('input', { class: 'annain', autocomplete: 'off', 'aria-label': 'Type a message', value: AnnaUI.draft,
      oninput: e => { AnnaUI.draft = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') send(); else if (e.key === 'Escape') setOpen(false); },
      onblur: () => setTimeout(() => { if (input.isConnected && !input.value.trim() && !bar.contains(document.activeElement)) setOpen(false); }, 150) });
    const bubble = el('button', { class: 'sbubble', title: 'Type a message', 'aria-label': 'Type a message', onclick: () => { setOpen(true); input.focus(); } }, icon('chat'));
    const bar = el('div', { class: 'sbar' + (AnnaUI.open ? ' open' : '') }, bubble, input, el('button', { class: 'ssend', title: 'Send', 'aria-label': 'Send', onclick: send }, '➤'));
    function setOpen(on) { AnnaUI.open = on; bar.classList.toggle('open', on); if (!on) input.blur(); }
    const head = el('div', { class: 'annahead' }, el('span', {}), el('h1', { class: 'annatitle' }, a.name),
      el('div', { class: 'annabtns' },
        el('button', { class: 'round', id: 'annamic', title: 'Voice input (push to talk)', 'aria-label': 'Voice input', onclick: () => { setOpen(true); toggleListening(input); } }, icon('mic')),
        el('button', { class: 'round', title: 'Settings', 'aria-label': 'Anna settings', onclick: annaSettings }, icon('gear'))));
    const cv = el('canvas', { class: 'galaxy', tabindex: 0, 'aria-label': 'Galaxy of agents. Arrow keys rotate, plus and minus zoom.' });
    const panel = el('aside', { class: 'spanel', hidden: true }), chips = el('div', { class: 'schips' }), prop = el('div', { class: 'sprop', hidden: true });
    const space = el('div', { class: 'space' }, cv,
      el('div', { class: 'stool' }, chips, el('div', { class: 'srow' },
        el('button', { class: 'small', title: 'Move the busiest agents closer to the sun', onclick: () => { optimizeLayout(); drawPanel(); } }, 'Optimise layout'),
        el('button', { class: 'small', onclick: () => { Galaxy.yaw = 0.6; Galaxy.pitch = 0.5; Galaxy.zoom = 1; } }, 'Reset view'))),
      panel, prop,
      bar);
    function drawChips() { fill(chips, a.agents.map(g => el('button', { class: 'chipA' + (AnnaUI.sel === g.id ? ' on' : '') + (g.enabled ? '' : ' off'), onclick: () => { AnnaUI.sel = g.id; drawChips(); drawPanel(); } }, el('i', { style: `background:${g.color}` }), g.name))); }
    function drawPanel() {
      const g = a.agents.find(x => x.id === AnnaUI.sel); if (!g) { panel.hidden = true; return; }
      const row = (label, ctl, hint) => el('label', { class: 'frow' }, el('span', {}, label), ctl, hint ? el('small', {}, hint) : null);
      const prio = el('input', { type: 'range', min: 1, max: 5, step: 1, value: g.priority, oninput: e => { g.priority = +e.target.value; save(); prioOut.textContent = g.priority; } }), prioOut = el('b', {}, String(g.priority));
      const pace = el('input', { type: 'range', min: 0.3, max: 2, step: 0.1, value: g.pace || 1, oninput: e => { g.pace = +e.target.value; save(); } });
      fill(panel, el('div', { class: 'sph' }, el('i', { style: `background:${g.color}` }), el('h3', {}, g.name), el('span', { class: 'grow' }),
          el('label', { class: 'switch', title: g.enabled ? 'Switch off' : 'Switch on' }, el('input', { type: 'checkbox', checked: g.enabled, onchange: e => { g.enabled = e.target.checked; save(); drawChips(); } }), el('span', {}, g.enabled ? 'On' : 'Off')),
          el('button', { class: 'ghost', title: 'Close', onclick: () => { AnnaUI.sel = ''; panel.hidden = true; drawChips(); } }, '✕')),
        el('p', { class: 'hint' }, agentStat(g.id) + ' · ' + a.log.filter(r => r.agent === g.id).length + ' requests routed'),
        row('Priority ', el('div', { class: 'inline' }, prio, prioOut), '1 = closest to the sun: asked first and given work first.'),
        row('Pace', pace, 'Slow = thorough, fast = quick answers. Shown as orbit speed.'),
        row('Colour', el('input', { type: 'color', value: g.color, oninput: e => { g.color = e.target.value; save(); drawChips(); } })),
        row('Role', el('input', { value: g.role, onchange: e => { g.role = e.target.value; save(); } })),
        row('Instructions', el('textarea', { rows: 4, placeholder: 'How this agent should behave (used when an LLM is connected)', value: g.instructions, onchange: e => { g.instructions = e.target.value; save(); } })));
      panel.hidden = false;
    }
    function drawProp() {
      const r = a.log.find(x => x.status === 'proposed'); if (!r) { prop.hidden = true; return; }
      fill(prop, el('div', { class: 'rtext' }, r.text), el('div', { class: 'rmeta' }, r.agent ? ['→ ', el('b', {}, agentName(r.agent)), ' agent '] : 'No agent is switched on for this. ',
        el('button', { class: 'primary small', onclick: () => confirmRequest(r) }, 'Confirm'), ' ', el('button', { class: 'small', onclick: () => { r.status = 'dismissed'; commit(); } }, 'Dismiss')));
      prop.hidden = false;
    }
    space.prepend(head);
    root.replaceChildren(el('div', { class: 'page anna' }, space));
    drawChips(); drawPanel(); drawProp();
    galaxyPointer(cv, id => { AnnaUI.sel = id; drawChips(); drawPanel(); }, annaSettings, id => { AnnaUI.sel = id; drawChips(); drawPanel(); });
    startGalaxy(cv);
  }
};

function annaSettings() {
  const a = anna();
  modal(close => {
    const box = el('div', { class: 'dlg-body annaset' });
    const draw = () => {
      const link = el('input', { type: 'url', placeholder: 'https://elevenlabs.io/…  (your agent or voice link)', value: a.voice.link, class: 'grow' });
      const linkMsg = el('small', { class: 'hint' }, a.voice.link ? (voiceLinkOk(a.voice.link) ? 'Link looks valid.' : 'Only https links on elevenlabs.io or elevenlabs.ai are accepted.') : 'Optional. Opens in a new tab from the link button.');
      link.onchange = () => { const v = link.value.trim(); if (v && !voiceLinkOk(v)) { linkMsg.textContent = 'Only https links on elevenlabs.io or elevenlabs.ai are accepted.'; return; } a.voice.link = v; save(); draw(); };
      fill(box, el('h2', {}, 'Anna settings'),
        el('h4', {}, 'General'),
        el('label', {}, 'Name', el('input', { value: a.name, onchange: e => { a.name = e.target.value.trim() || 'Anna'; commit(); draw(); } })),
        el('label', {}, 'When Anna wants to act', sel([['ask', 'Ask me first (recommended)'], ['suggest', 'Only suggest, never act']], a.autonomy, { onchange: e => { a.autonomy = e.target.value; save(); } })),
        el('h4', {}, 'Language model'),
        el('div', { class: 'grid2' },
          el('label', {}, 'Provider', sel([['none', 'Not connected'], ['anthropic', 'Anthropic Claude'], ['openai', 'OpenAI'], ['local', 'Local model'], ['other', 'Other']], a.llm.provider, { onchange: e => { a.llm.provider = e.target.value; delete a.llm.key; a.llm.model = ''; save(); draw(); } })),
          a.llm.provider === 'none' ? null : el('label', {}, 'Model', el('input', { value: a.llm.model, placeholder: a.llm.provider === 'anthropic' ? CLAUDE_MODELS[0][0] : 'model name', onchange: e => { a.llm.model = e.target.value.trim(); save(); } }))),
        a.llm.provider === 'local' || a.llm.provider === 'other' ? el('label', {}, 'Server address', el('input', { type: 'url', value: a.llm.url || '', placeholder: 'http://localhost:11434/v1', onchange: e => { a.llm.url = e.target.value.trim(); save(); } })) : null,
        a.llm.provider === 'none' ? null : el('label', {}, 'API key', el('input', { type: 'password', value: a.llm.key || '', autocomplete: 'new-password', spellcheck: false, onchange: e => { a.llm.key = e.target.value.trim(); save(); } })),
        el('p', { class: 'hint' }, 'For now this connection is used only to read food photos. The key stays on this device and is never synced.'),
        el('h4', {}, 'Voice (ElevenLabs)'),
        el('label', {}, 'Voice link', el('div', { class: 'inline' }, link,
          el('button', { type: 'button', disabled: !voiceLinkOk(a.voice.link), onclick: () => window.open(a.voice.link, '_blank', 'noopener') }, 'Open'))), linkMsg,
        el('div', { class: 'grid2' },
          el('label', {}, 'Dictation language', sel([['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['de-DE', 'Deutsch'], ['fr-FR', 'Français'], ['es-ES', 'Español']], a.voice.lang, { onchange: e => { a.voice.lang = e.target.value; save(); } })),
          el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: a.voice.autoSend, onchange: e => { a.voice.autoSend = e.target.checked; save(); } }), 'Send when I stop speaking')),
        el('h4', {}, 'Agents'),
        a.agents.map((g, i) => el('div', { class: 'agrow' },
          el('input', { type: 'checkbox', checked: g.enabled, title: 'On', onchange: e => { g.enabled = e.target.checked; commit(); } }),
          el('input', { value: g.name, class: 'grow', onchange: e => { g.name = e.target.value.trim() || g.name; commit(); } }),
          el('input', { value: g.role, class: 'agrole grow', onchange: e => { g.role = e.target.value; save(); } }),
          el('button', { class: 'ghost', title: 'Remove agent', onclick: () => { a.agents.splice(i, 1); if (AnnaUI.sel === g.id) AnnaUI.sel = ''; commit(); draw(); } }, '✕'))),
        el('div', { class: 'dlg-actions' },
          el('button', { onclick: () => { a.agents.push({ id: uid(), name: 'New agent', enabled: true, role: 'Describe what this agent does.', instructions: '' }); commit(); draw(); } }, 'Add agent'),
          el('button', { class: 'ghost', onclick: () => { a.agents = DEFAULT_AGENTS(); AnnaUI.sel = ''; commit(); draw(); } }, 'Reset agents'),
          el('span', { class: 'grow' }), el('button', { class: 'primary', onclick: close }, 'Done')));
    };
    draw(); return box;
  });
}
