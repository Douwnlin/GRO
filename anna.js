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

// ---- the painted orrery: Anna is the sun, agents are planets. Hand-painted textures are made once on canvas, then moved. ----
const RINGS = [0, 132, 184, 236, 288, 340];
const AGENT_DEFAULTS = { tasks: { priority: 1, color: '#4a90e2' }, calendar: { priority: 2, color: '#e2a04a' }, mail: { priority: 3, color: '#e24a6f' },
  notes: { priority: 4, color: '#8ae24a' }, money: { priority: 4, color: '#4ae2b5' }, mediator: { priority: 5, color: '#a04ae2' } };
const Galaxy = { yaw: 0.6, pitch: 0.4, zoom: 1, planets: {}, tex: {}, art: null, sky: null, raf: 0, drag: null, hits: [], gt: 0, last: 0, hover: '', focus: '' };

function seedRand(seed) { let s = (seed % 2147483646) + 1; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
const hashOf = t => [...String(t)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 2147483647, 7);
function shade(hex, amt) { const n = parseInt(hex.slice(1), 16), f = c => Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt)); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }
const paper = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
// one brush stroke: a few overlapping, slightly ragged ellipses
function stroke(c, r, x, y, len, wid, ang, colour, alpha) {
  c.fillStyle = colour;
  for (let i = 0; i < 3; i++) { c.globalAlpha = alpha * (1 - i * 0.22); c.beginPath(); c.ellipse(x + (r() - 0.5) * wid, y + (r() - 0.5) * wid * 0.7, len * (0.75 + r() * 0.35), wid * (0.6 + r() * 0.5), ang + (r() - 0.5) * 0.18, 0, 7); c.fill(); }
  c.globalAlpha = 1;
}
// a surface that repeats left-to-right, so a planet can turn for ever without a seam
function planetTexture(id, colour, kind) {
  const W = 384, H = 192, cv = paper(W, H), c = cv.getContext('2d'), r = seedRand(hashOf(id));
  const wrap = (x, y, len, wid, ang, col, al) => { const s = r() * 1e6 | 0; [-W, 0, W].forEach(dx => stroke(c, seedRand(s), x + dx, y, len, wid, ang, col, al)); };
  const tones = [shade(colour, -0.55), shade(colour, -0.25), colour, shade(colour, 0.25), shade(colour, 0.55), '#c9824a', '#2f8f86'];
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, shade(colour, -0.35)); g.addColorStop(0.5, colour); g.addColorStop(1, shade(colour, -0.45)); c.fillStyle = g; c.fillRect(0, 0, W, H);
  if (kind === 0 || kind === 3) {          // gas giant: flowing bands and storms
    for (let b = 0; b < 16; b++) { const y = (b + 0.5) * H / 16, col = tones[(r() * tones.length) | 0]; for (let i = 0; i < 9; i++) wrap(r() * W, y + Math.sin(i + b) * 3, 34 + r() * 46, 2 + r() * 5, Math.sin(i * 0.9 + b) * 0.07, col, 0.55); }
    for (let i = 0; i < 4; i++) { const x = r() * W, y = H * (0.25 + r() * 0.5); [14, 9, 4].forEach((s, k) => wrap(x, y, s * 1.6, s * 0.7, 0, tones[k * 2], 0.8)); }
  } else if (kind === 1 || kind === 4) {   // rocky world: land, sea and cloud
    for (let i = 0; i < 26; i++) { const x = r() * W, y = H * (0.12 + r() * 0.76), col = r() < 0.5 ? '#3f7d5c' : r() < 0.6 ? '#b98a52' : shade(colour, -0.5); for (let k = 0; k < 14; k++) wrap(x + (r() - 0.5) * 52, y + (r() - 0.5) * 30, 4 + r() * 13, 2 + r() * 7, r() * 3, k % 4 ? col : shade(colour, 0.3), 0.6); }
    for (let i = 0; i < 46; i++) wrap(r() * W, r() * H, 10 + r() * 30, 1 + r() * 3, -0.12 + r() * 0.24, '#e9f2ee', 0.28);
  } else {                                 // old moon: patches, craters with lit lips
    for (let i = 0; i < 160; i++) wrap(r() * W, r() * H, 5 + r() * 20, 3 + r() * 10, r() * 3, tones[(r() * 5) | 0], 0.35);
    for (let i = 0; i < 26; i++) { const x = r() * W, y = r() * H, s = 3 + r() * r() * 15; wrap(x + s * 0.18, y + s * 0.18, s, s * 0.8, 0, shade(colour, 0.55), 0.55); wrap(x, y, s * 0.9, s * 0.72, 0, shade(colour, -0.6), 0.75); }
  }
  for (let i = 0; i < 240; i++) wrap(r() * W, r() * H, 2 + r() * 9, 0.6 + r() * 1.8, r() * 0.5 - 0.25, tones[(r() * tones.length) | 0], 0.3);   // loose flecks of paint
  return cv;
}
// invented little glyphs: straight strokes and dots on a 3x3 grid, one per agent (so colour is not the only difference)
function glyph(c, seed, x, y, s, colour) {
  const r = seedRand(seed * 7 + 3), pt = n => [x + (n % 3 - 1) * s / 2, y + ((n / 3 | 0) - 1) * s / 2];
  c.strokeStyle = c.fillStyle = colour; c.lineWidth = Math.max(1, s / 9); c.lineCap = 'round';
  let at = (r() * 9) | 0; c.beginPath(); c.moveTo(...pt(at));
  for (let i = 0; i < 4; i++) { at = (at + 1 + ((r() * 7) | 0)) % 9; c.lineTo(...pt(at)); }
  c.stroke(); c.beginPath(); c.arc(...pt((r() * 9) | 0), s / 8, 0, 7); c.fill();
}
function makeArt() {
  // shadow with a painted edge, facing right (away from a sun on the left)
  const sh = paper(256, 256), s = sh.getContext('2d'), r = seedRand(99);
  s.beginPath(); s.arc(128, 128, 128, 0, 7); s.clip();
  // several soft layers of dusk, then short brush dabs that break up the edge without drawing a line
  for (let i = 0; i < 7; i++) { const x = 112 + i * 13; s.fillStyle = 'rgba(12,10,44,.14)'; s.beginPath(); s.moveTo(x + 26, -4); s.bezierCurveTo(x - 34, 70, x - 34, 186, x + 26, 260); s.lineTo(262, 260); s.lineTo(262, -4); s.fill(); }
  for (let i = 0; i < 150; i++) { const t = r(), y = t * 256, x = 150 - Math.sin(t * Math.PI) * 36 + (r() - 0.5) * 60; stroke(s, r, x, y, 6 + r() * 18, 2 + r() * 5, -0.5 + (r() - 0.5) * 0.5, '#171244', 0.09); }
  const g = s.createLinearGradient(130, 0, 256, 0); g.addColorStop(0, 'rgba(4,4,20,0)'); g.addColorStop(1, 'rgba(4,4,20,.6)'); s.fillStyle = g; s.fillRect(0, 0, 256, 256);
  // the sun's painted skin
  const sun = paper(256, 256), c = sun.getContext('2d'), q = seedRand(5);
  c.beginPath(); c.arc(128, 128, 128, 0, 7); c.clip(); c.fillStyle = '#ff9a2e'; c.fillRect(0, 0, 256, 256);
  const hot = ['#ffd96b', '#ffb83d', '#ff7a1f', '#fff0b0', '#e85b14'];
  for (let i = 0; i < 620; i++) { const a = q() * 7, d = Math.sqrt(q()) * 126, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d; stroke(c, q, x, y, 4 + q() * 17, 1.5 + q() * 5, a + 1.57 + (q() - 0.5), hot[(q() * hot.length) | 0], 0.5); }
  return { shadow: sh, sun };
}
// the painted sky, repainted only when the size changes
function paintSky(W, H) {
  const cv = paper(W, H), c = cv.getContext('2d'), r = seedRand(17);
  const g = c.createRadialGradient(W * 0.56, H * 0.46, 0, W * 0.5, H * 0.5, Math.max(W, H) * 0.75); g.addColorStop(0, '#1b1844'); g.addColorStop(0.45, '#0c0b2a'); g.addColorStop(1, '#040411'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  [['#1d6f78', 0.18, 0.24], ['#5a2f7a', 0.82, 0.2], ['#14505e', 0.76, 0.84], ['#8a3d2c', 0.2, 0.86]].forEach(([col, fx, fy]) => {
    for (let i = 0; i < 90; i++) stroke(c, r, W * fx + (r() - 0.5) * W * 0.42, H * fy + (r() - 0.5) * H * 0.24 + (r() - 0.5) * 30, 20 + r() * 80, 4 + r() * 16, -0.45 + r() * 0.3, col, 0.035);
  });
  for (let i = 0; i < W * H / 2600; i++) { const s = r(); c.globalAlpha = 0.2 + r() * 0.6; c.fillStyle = s > 0.93 ? '#ffd9a0' : s > 0.86 ? '#9ff0e4' : '#fff'; const d = r() < 0.985 ? r() * 1.3 + 0.3 : 2.2; c.fillRect(r() * W, r() * H, d, d); }
  c.globalAlpha = 1;
  return cv;
}
const agentCount = id => ({ tasks: S.tasks.filter(t => !t.done).length, calendar: S.tasks.filter(t => t.time && t.due === today()).length,
  mail: (S.mail || []).filter(m => m.folder === 'inbox' && !m.read).length, notes: S.notes.filter(n => !n.trashed).length, money: S.money.items.length }[id] || 0);
const agentStat = id => ({ tasks: agentCount(id) + ' open tasks', calendar: agentCount(id) + ' timed today', mail: agentCount(id) + ' unread', notes: agentCount(id) + ' notes', money: agentCount(id) + ' items' }[id] || 'No data yet');

function project(x, y, z, W, H) {
  const cy = Math.cos(Galaxy.yaw), sy = Math.sin(Galaxy.yaw), cp = Math.cos(Galaxy.pitch), sp = Math.sin(Galaxy.pitch);
  const x1 = x * cy - z * sy, z1 = x * sy + z * cy, y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
  const fit = Math.max(0.46, Math.min(1.75, Math.min(W / 790, H / 470)));
  const k = (1100 / (1100 - z2)) * Galaxy.zoom * fit;
  return { x: (Galaxy.cx || W / 2) + x1 * k, y: H / 2 - y1 * k, k, z: z2 };
}

function startGalaxy(cv, getW, tip) {
  cancelAnimationFrame(Galaxy.raf); Galaxy.art = Galaxy.art || makeArt();
  const ctx = cv.getContext('2d');
  const frame = now => {
    if (!cv.isConnected) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) { Galaxy.raf = requestAnimationFrame(frame); return; }
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    if (!Galaxy.sky || Galaxy.sky.width !== W || Galaxy.sky.height !== H) Galaxy.sky = paintSky(W, H);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const a = anna(), real = Math.min(0.05, (now - (Galaxy.last || now)) / 1000); Galaxy.last = now;
    const dt = a.paused ? 0 : real; Galaxy.gt += dt;
    const time = Galaxy.gt, tcx = AnnaUI.sel && W > 900 ? (W - 320) / 2 : W / 2; // keep the system clear of the open panel
    Galaxy.cx = (Galaxy.cx || tcx) + (tcx - (Galaxy.cx || tcx)) * Math.min(1, real * 6);
    ctx.drawImage(Galaxy.sky, 0, 0, W, H);
    ctx.fillStyle = '#cfe9ff'; const sr = seedRand(3);   // a few stars that shimmer slowly
    for (let i = 0; i < 40; i++) { const x = sr() * W, y = sr() * H, ph = sr() * 7; ctx.globalAlpha = 0.25 + 0.35 * Math.sin(time * 0.7 + ph); ctx.fillRect(x, y, 1.8, 1.8); }
    ctx.globalAlpha = 1;
    const sun = project(0, 0, 0, W, H), act = Galaxy.focus || Galaxy.hover;
    // orbits: brass lines with invented tick marks, and belts of dust
    const path = (R, from = 0, to = Math.PI * 2) => { ctx.beginPath(); for (let s = 0; s <= 96; s++) { const th = from + (s / 96) * (to - from), p = project(Math.cos(th) * R, 0, Math.sin(th) * R, W, H); s ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); } };
    for (let i = 1; i <= 5; i++) {
      const R = RINGS[i], mine = a.agents.filter(g => g.priority === i), lit = mine.some(g => g.id === AnnaUI.sel || g.id === act);
      path(R); ctx.strokeStyle = lit ? 'rgba(255,214,140,.85)' : 'rgba(201,164,106,.3)'; ctx.lineWidth = lit ? 1.8 : 1; ctx.stroke();
      path(R + 5); ctx.strokeStyle = 'rgba(95,200,190,.12)'; ctx.lineWidth = 1; ctx.stroke();
      const r = seedRand(i * 131);
      for (let t = 0; t < 3; t++) { const th = r() * 7, p = project(Math.cos(th) * R, 0, Math.sin(th) * R, W, H); glyph(ctx, i * 20 + t, p.x, p.y, 6 * p.k, lit ? '#ffdc99' : 'rgba(214,180,120,.6)'); }
      ctx.fillStyle = '#d9c7a0';
      for (let d = 0; d < 120; d++) { const th = r() * 7 + time * (0.05 - i * 0.006), rr = R + (r() - 0.5) * 20, p = project(Math.cos(th) * rr, (r() - 0.5) * 5, Math.sin(th) * rr, W, H); ctx.globalAlpha = 0.12 + r() * 0.3; const s = (0.6 + r() * 1.3) * p.k; ctx.fillRect(p.x, p.y, s, s); }
      ctx.globalAlpha = 1;
    }
    // bodies, drawn from back to front
    const bodies = [{ sun: true, z: sun.z }];
    a.agents.forEach((g, i) => {
      const pl = Galaxy.planets[g.id] || (Galaxy.planets[g.id] = { angle: i * 2.39996 + 0.5, dist: RINGS[g.priority || 3], spin: i * 61 });   // golden-angle offsets keep them apart
      const target = RINGS[Math.max(1, Math.min(5, g.priority || 3))];
      if (!pl.dragging) { pl.dist += (target - pl.dist) * Math.min(1, real * 3); pl.angle += dt * 0.11 * (g.pace || 1) * (g.enabled ? 1 : 0.3) * Math.pow(132 / Math.max(90, pl.dist), 1.2); }
      pl.spin += dt * (7 + (i % 3) * 3);
      const p = project(Math.cos(pl.angle) * pl.dist, 0, Math.sin(pl.angle) * pl.dist, W, H);
      bodies.push({ g, i, pl, p, z: p.z, r: 22 + (i % 3) * 4 + Math.min(8, Math.sqrt(agentCount(g.id)) * 1.6) });
    });
    bodies.sort((x, y) => x.z - y.z); Galaxy.hits = [];
    const lit = AnnaUI.litAt && Date.now() - AnnaUI.litAt < 1800 ? AnnaUI.lit : '', labels = [];
    bodies.forEach(b => {
      if (b.sun) {
        const pulse = 1 + 0.025 * Math.sin(time * 1.1), k = sun.k * pulse, R = 46 * k;
        let gr = ctx.createRadialGradient(sun.x, sun.y, R * 0.6, sun.x, sun.y, R * 5); gr.addColorStop(0, 'rgba(255,186,90,.6)'); gr.addColorStop(0.3, 'rgba(255,120,50,.2)'); gr.addColorStop(1, 'rgba(255,100,40,0)');
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(sun.x, sun.y, R * 5, 0, 7); ctx.fill();
        const q = seedRand(8);   // painted flares
        for (let f = 0; f < 90; f++) { const an = q() * 7 + time * 0.03, len = R * (0.07 + q() * 0.17) * (1 + 0.2 * Math.sin(time * 0.9 + f)); stroke(ctx, seedRand(f + 1), sun.x + Math.cos(an) * (R + len * 0.4), sun.y + Math.sin(an) * (R + len * 0.4), len, R * 0.07, an + 0.5, f % 3 ? '#ff9b33' : '#ffd36b', 0.16); }
        ctx.globalCompositeOperation = 'source-over';
        ctx.save(); ctx.beginPath(); ctx.arc(sun.x, sun.y, R, 0, 7); ctx.clip();
        [[0.04, 1, 1], [-0.07, 1.16, 0.4]].forEach(([sp, sc, al]) => { ctx.save(); ctx.translate(sun.x, sun.y); ctx.rotate(time * sp); ctx.globalAlpha = al; ctx.drawImage(Galaxy.art.sun, -R * sc, -R * sc, R * 2 * sc, R * 2 * sc); ctx.restore(); });
        gr = ctx.createRadialGradient(sun.x - R * 0.25, sun.y - R * 0.3, 0, sun.x, sun.y, R); gr.addColorStop(0, 'rgba(255,252,220,.85)'); gr.addColorStop(0.5, 'rgba(255,210,110,.15)'); gr.addColorStop(1, 'rgba(190,60,10,.55)');
        ctx.fillStyle = gr; ctx.fillRect(sun.x - R, sun.y - R, R * 2, R * 2); ctx.restore();
        // brass rings with sigils, turning slowly in opposite directions
        [[1.34, 0.05, 12], [1.62, -0.032, 18]].forEach(([m, sp, n], j) => {
          ctx.strokeStyle = 'rgba(240,196,120,.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(sun.x, sun.y, R * m, 0, 7); ctx.stroke();
          for (let t = 0; t < n; t++) { const an = t / n * Math.PI * 2 + time * sp; glyph(ctx, j * 40 + t, sun.x + Math.cos(an) * R * (m + 0.12), sun.y + Math.sin(an) * R * (m + 0.12), 6.5 * k, 'rgba(255,214,150,.6)'); }
        });
        ctx.font = `700 ${Math.round(Math.max(13, 15 * k))}px Georgia, "Times New Roman", serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,238,190,.75)'; ctx.strokeText(a.name.toUpperCase(), sun.x, sun.y); ctx.fillStyle = '#3b1602'; ctx.fillText(a.name.toUpperCase(), sun.x, sun.y);
        Galaxy.hits.push({ id: 'sun', x: sun.x, y: sun.y, r: R });
        return;
      }
      const { g, i, p, pl } = b, r = b.r * p.k, off = !g.enabled, col = off ? '#6b7088' : (g.color || '#4a90e2'), on = AnnaUI.sel === g.id || act === g.id;
      const key = g.id + col; const tex = Galaxy.tex[key] || (Galaxy.tex[key] = planetTexture(g.id, col, i % 6));
      const toSun = Math.atan2(sun.y - p.y, sun.x - p.x), tilt = -0.32 + (i % 3) * 0.3;
      const ring = front => { if (i % 3 !== 1) return; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(tilt); [[1.55, 3.2, 'rgba(214,176,112,.75)'], [1.82, 1.4, 'rgba(120,205,195,.55)'], [1.98, 0.8, 'rgba(240,220,180,.4)']].forEach(([m, w, c2]) => { ctx.strokeStyle = c2; ctx.lineWidth = w * p.k; ctx.beginPath(); ctx.ellipse(0, 0, r * m, r * m * 0.34, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2); ctx.stroke(); }); ctx.restore(); };
      ctx.globalAlpha = off ? 0.65 : 1;
      if (!off) { const gl = ctx.createRadialGradient(p.x, p.y, r * 0.9, p.x, p.y, r * 1.6); gl.addColorStop(0, col + '40'); gl.addColorStop(1, col + '00'); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(p.x, p.y, r * 1.6, 0, 7); ctx.fill(); }
      ring(false);
      ctx.save(); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.clip();
      ctx.translate(p.x, p.y); ctx.rotate(tilt);
      const tw = r * 4, o = (pl.spin % 384) / 384 * tw;
      ctx.drawImage(tex, -r - o, -r, tw, r * 2); ctx.drawImage(tex, -r - o + tw, -r, tw, r * 2);
      ctx.rotate(-tilt);
      let limb = ctx.createRadialGradient(Math.cos(toSun) * r * 0.45, Math.sin(toSun) * r * 0.45, r * 0.1, 0, 0, r); limb.addColorStop(0, 'rgba(255,230,180,.34)'); limb.addColorStop(0.55, 'rgba(255,210,150,0)'); limb.addColorStop(1, 'rgba(8,6,30,.55)');
      ctx.fillStyle = limb; ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.rotate(toSun + Math.PI); ctx.drawImage(Galaxy.art.shadow, -r, -r, r * 2, r * 2);
      ctx.restore();
      // warm light on the sunward edge, cool bounce light on the far edge
      ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,206,130,.9)'; ctx.lineWidth = Math.max(1, r * 0.09); ctx.beginPath(); ctx.arc(p.x, p.y, r - ctx.lineWidth / 2, toSun - 1.05, toSun + 1.05); ctx.stroke();
      ctx.strokeStyle = 'rgba(90,220,205,.45)'; ctx.lineWidth = Math.max(0.8, r * 0.05); ctx.beginPath(); ctx.arc(p.x, p.y, r - ctx.lineWidth / 2, toSun + Math.PI - 0.8, toSun + Math.PI + 0.8); ctx.stroke();
      ring(true);
      if (i % 3 === 2) { const an = time * 0.5 + i, mx = p.x + Math.cos(an) * r * 1.7, my = p.y + Math.sin(an) * r * 0.55; if (Math.sin(an) > -0.2 || Math.abs(mx - p.x) > r) { ctx.fillStyle = '#cdbfa6'; ctx.beginPath(); ctx.arc(mx, my, r * 0.16, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(12,10,44,.55)'; ctx.beginPath(); ctx.arc(mx + r * 0.04, my, r * 0.13, -1.4, 1.4); ctx.fill(); } }
      ctx.globalAlpha = 1;
      if (on || lit === g.id) {
        const R = r * (i % 3 === 1 ? 2.15 : 1.4) + (lit === g.id ? 3 * Math.sin(time * 8) : 0);
        ctx.strokeStyle = '#ffdf9e'; ctx.lineWidth = Galaxy.focus === g.id ? 2.5 : 1.4; ctx.setLineDash([9, 5]); ctx.lineDashOffset = -time * 6; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      }
      labels.push({ g, i, x: p.x, y: p.y + r * (i % 3 === 1 ? 1.25 : 1) + 8, off, on });
      Galaxy.hits.push({ id: g.id, x: p.x, y: p.y, r: Math.max(18, r + 6) });
    });
    // name plates last, so they stay readable
    ctx.font = '600 12.5px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    labels.forEach(l => {
      const text = l.g.name, w = ctx.measureText(text).width + 30, x = Math.max(4, Math.min(cv.clientWidth - w - 4, l.x - w / 2));
      ctx.fillStyle = 'rgba(8,8,26,.82)'; ctx.strokeStyle = l.on ? '#ffdf9e' : 'rgba(201,164,106,.45)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + 6, l.y); ctx.lineTo(x + w - 6, l.y); ctx.lineTo(x + w, l.y + 10); ctx.lineTo(x + w - 6, l.y + 20); ctx.lineTo(x + 6, l.y + 20); ctx.lineTo(x, l.y + 10); ctx.closePath(); ctx.fill(); ctx.stroke();
      glyph(ctx, hashOf(l.g.id) % 997, x + 13, l.y + 10, 9, l.off ? '#8d93b0' : shade(l.g.color || '#4a90e2', 0.45));
      ctx.fillStyle = l.off ? '#9aa0bd' : '#f6efe0'; ctx.fillText(text, x + 23, l.y + 10.5);
    });
    // a request travelling from the sun to the agent it was given to
    if (lit) { const b = bodies.find(x => x.g && x.g.id === lit), f = (Date.now() - AnnaUI.litAt) / 1200; if (b && f < 1) { const x = sun.x + (b.p.x - sun.x) * f, y = sun.y + (b.p.y - sun.y) * f;
      ctx.strokeStyle = 'rgba(255,230,160,.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sun.x, sun.y); ctx.lineTo(x, y); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill(); } }
    // the small card for the planet under the pointer or with keyboard focus
    if (tip) {
      const h = act && act !== AnnaUI.sel && !Galaxy.drag && Galaxy.hits.find(x => x.id === act), g = h && a.agents.find(x => x.id === act);
      tip.hidden = !g;
      if (g) {
        if (tip.dataset.id !== g.id + g.name + g.role) { tip.dataset.id = g.id + g.name + g.role; fill(tip, el('b', { 'data-user': '1' }, g.name), el('span', {}, g.role)); }
        tip.style.left = Math.max(8, Math.min(W - tip.offsetWidth - 8, h.x - tip.offsetWidth / 2)) + 'px';
        tip.style.top = (h.y - h.r - tip.offsetHeight - 14 > 60 ? h.y - h.r - tip.offsetHeight - 14 : h.y + h.r + 38) + 'px';
      }
    }
    Galaxy.raf = requestAnimationFrame(frame);
  };
  Galaxy.raf = requestAnimationFrame(frame);
}
function galaxyPointer(cv, onSelect, onSun, onMoved, onBlank) {
  const pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (cv.clientWidth / r.width), y: (e.clientY - r.top) * (cv.clientHeight / r.height) }; };
  const hit = p => Galaxy.hits.slice().reverse().find(h => Math.hypot(h.x - p.x, h.y - p.y) <= h.r);
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); const p = pos(e), h = hit(p);
    Galaxy.drag = { id: h ? h.id : '', sx: p.x, sy: p.y, moved: false, yaw: Galaxy.yaw, pitch: Galaxy.pitch }; cv.classList.add('grab'); };
  cv.onpointermove = e => { const p = pos(e), d = Galaxy.drag;
    if (!d) { const h = hit(p); Galaxy.hover = h && h.id !== 'sun' ? h.id : ''; cv.style.cursor = h ? 'pointer' : 'grab'; return; }
    if (!d.moved && Math.hypot(p.x - d.sx, p.y - d.sy) > 4) d.moved = true; if (!d.moved) return;
    if (d.id && d.id !== 'sun') { // drag a planet in or out to change its orbit (priority)
      const pl = Galaxy.planets[d.id]; pl.dragging = true; const W = cv.clientWidth, H = cv.clientHeight; let best = 1e9, br = pl.dist;
      for (let r = 50; r <= 420; r += 4) { const q = project(Math.cos(pl.angle) * r, 0, Math.sin(pl.angle) * r, W, H), dd = Math.hypot(q.x - p.x, q.y - p.y); if (dd < best) { best = dd; br = r; } }
      pl.dist = br;
    } else if (!d.id || d.id === 'sun') { Galaxy.yaw = d.yaw + (p.x - d.sx) * 0.006; Galaxy.pitch = Math.max(0.05, Math.min(1.45, d.pitch + (p.y - d.sy) * 0.005)); } };
  cv.onpointerleave = () => { Galaxy.hover = ''; };
  cv.onpointerup = e => { const d = Galaxy.drag; Galaxy.drag = null; cv.classList.remove('grab'); if (!d) return;
    if (d.id && d.id !== 'sun') { const pl = Galaxy.planets[d.id]; pl.dragging = false;
      if (d.moved) { const g = anna().agents.find(x => x.id === d.id); let bi = 1; for (let i = 2; i <= 5; i++) if (Math.abs(RINGS[i] - pl.dist) < Math.abs(RINGS[bi] - pl.dist)) bi = i; g.priority = bi; save(); onMoved(d.id); } else onSelect(d.id); }
    else if (!d.moved && d.id === 'sun') onSun(); else if (!d.moved && !d.id) onBlank(); };
  cv.onwheel = e => { e.preventDefault(); Galaxy.zoom = Math.max(0.45, Math.min(2.6, Galaxy.zoom * Math.exp(-e.deltaY * 0.0012))); };
  cv.onkeydown = e => { const k = { ArrowLeft: () => Galaxy.yaw -= 0.1, ArrowRight: () => Galaxy.yaw += 0.1, ArrowUp: () => Galaxy.pitch = Math.max(0.05, Galaxy.pitch - 0.08), ArrowDown: () => Galaxy.pitch = Math.min(1.45, Galaxy.pitch + 0.08),
    '+': () => Galaxy.zoom = Math.min(2.6, Galaxy.zoom * 1.1), '=': () => Galaxy.zoom = Math.min(2.6, Galaxy.zoom * 1.1), '-': () => Galaxy.zoom = Math.max(0.45, Galaxy.zoom / 1.1) }[e.key]; if (k) { e.preventDefault(); k(); } };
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
    const pauseBtn = el('button', { class: 'round', onclick: () => { a.paused = !a.paused; save(); setPause(); } });
    function setPause() { const t = a.paused ? 'Resume animation' : 'Pause animation'; pauseBtn.title = t; pauseBtn.setAttribute('aria-label', t); pauseBtn.textContent = a.paused ? '▶' : '❚❚'; }
    if (a.paused === undefined) a.paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
    setPause();
    const head = el('div', { class: 'annahead' }, el('span', {}), el('h1', { class: 'annatitle' }, a.name),
      el('div', { class: 'annabtns' }, pauseBtn,
        el('button', { class: 'round', id: 'annamic', title: 'Voice input (push to talk)', 'aria-label': 'Voice input', onclick: () => { setOpen(true); toggleListening(input); } }, icon('mic')),
        el('button', { class: 'round', title: 'Settings', 'aria-label': 'Anna settings', onclick: annaSettings }, icon('gear'))));
    const cv = el('canvas', { class: 'galaxy', tabindex: 0, role: 'img', 'aria-label': 'A painted solar system: Anna is the sun and each planet is one of your agents. Arrow keys rotate, plus and minus zoom.' });
    const tip = el('div', { class: 'gtip', hidden: true, role: 'tooltip' });
    const close = () => { AnnaUI.sel = ''; panel.hidden = true; };
    const toggle = id => { if (AnnaUI.sel === id) return close(); AnnaUI.sel = id; drawPanel(); };
    const keys = el('ul', { class: 'gkeys', 'aria-label': 'Agents' }, a.agents.map(g => el('li', {}, el('button', {
      'data-user': '1', onfocus: () => { Galaxy.focus = g.id; }, onblur: () => { Galaxy.focus = ''; }, onclick: () => toggle(g.id) }, g.name + ': ' + g.role + (g.enabled ? '' : ' (off)')))));
    const panel = el('aside', { class: 'spanel', hidden: true }), prop = el('div', { class: 'sprop', hidden: true });
    const space = el('div', { class: 'space' }, cv,
      tip, keys, panel, prop,
      bar);
    function drawPanel() {
      const g = a.agents.find(x => x.id === AnnaUI.sel); if (!g) { panel.hidden = true; return; }
      const row = (label, ctl, hint) => el('label', { class: 'frow' }, el('span', {}, label), ctl, hint ? el('small', {}, hint) : null);
      const prio = el('input', { type: 'range', min: 1, max: 5, step: 1, value: g.priority, oninput: e => { g.priority = +e.target.value; save(); prioOut.textContent = g.priority; } }), prioOut = el('b', {}, String(g.priority));
      const pace = el('input', { type: 'range', min: 0.3, max: 2, step: 0.1, value: g.pace || 1, oninput: e => { g.pace = +e.target.value; save(); } });
      fill(panel, el('div', { class: 'sph' }, el('i', { style: `background:${g.color}` }), el('h3', {}, g.name), el('span', { class: 'grow' }),
          el('label', { class: 'switch', title: g.enabled ? 'Switch off' : 'Switch on' }, el('input', { type: 'checkbox', checked: g.enabled, onchange: e => { g.enabled = e.target.checked; save(); } }), el('span', {}, g.enabled ? 'On' : 'Off')),
          el('button', { class: 'ghost', title: 'Close', onclick: () => { AnnaUI.sel = ''; panel.hidden = true; } }, '✕')),
        el('p', { class: 'hint' }, agentStat(g.id) + ' · ' + a.log.filter(r => r.agent === g.id).length + ' requests routed'),
        row('Priority ', el('div', { class: 'inline' }, prio, prioOut), '1 = closest to the sun: asked first and given work first.'),
        row('Pace', pace, 'Slow = thorough, fast = quick answers. Shown as orbit speed.'),
        row('Colour', el('input', { type: 'color', value: g.color, oninput: e => { g.color = e.target.value; save(); } })),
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
    drawPanel(); drawProp();
    galaxyPointer(cv, toggle, annaSettings, id => { AnnaUI.sel = id; drawPanel(); }, close);
    space.onkeydown = e => { if (e.key === 'Escape' && !panel.hidden) close(); };
    Galaxy.focus = Galaxy.hover = '';
    startGalaxy(cv, null, tip);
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
