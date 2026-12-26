// Speech on your own computer through Speaches (https://github.com/speaches-ai/speaches): it turns what you say into text and
// reads Anna's replies aloud. Nothing leaves this computer. Without a running server the browser's own ways are used.
const Speech = (() => {
  const STT = 'Systran/faster-whisper-small';
  const VOICES = { de: ['speaches-ai/piper-de_DE-kerstin-low', 'kerstin'], en: ['speaches-ai/piper-en_GB-alba-medium', 'alba'] };
  let checked = 0, up = false, live = null, waiting = false, audio = null, playing = null, turn = 0, meter = null, wave = null, beat = 0, glow = 0, seen = 0;
  // only ever an address on this computer
  const base = () => {
    try { const u = new URL(anna().voice.server || 'http://localhost:8000'); return ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) ? u.origin : ''; } catch (e) { return ''; }
  };
  async function available() {
    if (Date.now() - checked < (up ? 30000 : 3000)) return up;
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 15000);   // long enough to answer the browser's "local network" question
    try { up = !!base() && (await fetch(base() + '/health', { signal: stop.signal })).ok; } catch (e) { up = false; }
    clearTimeout(timer); checked = Date.now(); return up;
  }
  // a model that is not there yet is downloaded once, then the request is made again
  async function ask(path, model, make) {
    let r = await fetch(base() + path, make());
    if (r.status === 404) {
      toast('Speaches is downloading a voice model. This happens once and can take a few minutes.');
      const got = await fetch(base() + '/v1/models/' + model, { method: 'POST' });
      if (!got.ok) throw new Error('download ' + got.status);
      r = await fetch(base() + path, make());
    }
    if (!r.ok) throw new Error('answer ' + r.status);
    return r;
  }
  // ---- listening ----
  const lit = on => { AnnaUI.listening = on; const b = document.getElementById('annamic'); if (b) b.classList.toggle('on', on); };
  function wav(samples, rate) {
    const b = new DataView(new ArrayBuffer(44 + samples.length * 2)), text = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
    text(0, 'RIFF'); b.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
    b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); text(36, 'data'); b.setUint32(40, samples.length * 2, true);
    samples.forEach((v, i) => b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
    return new Blob([b], { type: 'audio/wav' });
  }
  function place(input, said) {
    const box = input.isConnected ? input : document.querySelector('.annain');
    AnnaUI.draft = said; AnnaUI.spoken = true;
    if (box) { box.value = said; box.focus(); const bar = box.closest('.sbar'); if (bar) bar.classList.add('open'); AnnaUI.open = true; }
    if (anna().voice.autoSend) { AnnaUI.draft = ''; if (box) box.value = ''; submitRequest(said); }
  }
  async function transcribe(clip, input) {
    waiting = true; toast('Turning speech into text…');
    try {
      const r = await ask('/v1/audio/transcriptions', STT, () => {
        const form = new FormData(); form.append('file', clip, 'speech.wav'); form.append('model', STT); form.append('language', (anna().voice.lang || 'en').slice(0, 2));
        return { method: 'POST', body: form };
      });
      const said = String((await r.json()).text || '').replace(/\[[^\]]*\]|\([^)]*\)/g, '').trim();
      if (said) place(input, said); else toast('Nothing was heard. Check the microphone.');
    } catch (e) { checked = 0; toast('Speaches could not turn that into text: ' + e.message); }
    waiting = false;
  }
  async function record(input) {
    hush();
    if (live) return live.stop();
    if (waiting) return toast('Still working on the last recording.');
    if (!navigator.mediaDevices || !window.AudioContext) return toast('This device cannot record sound.');
    let stream; live = { stop() {} };
    audio = audio || new AudioContext(); audio.resume();   // made on your click, so the reply may be played later
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { live = null; return toast(e.name === 'NotFoundError' ? 'No microphone was found.' : 'Microphone blocked. Allow it for GRO, and in Windows under Settings > Privacy > Microphone.'); }
    const ctx = new AudioContext({ sampleRate: 16000 }), source = ctx.createMediaStreamSource(stream), tap = ctx.createScriptProcessor(4096, 1, 1);
    const parts = []; let count = 0, spoke = false, quiet = 0, floor = 1, done = false;
    const stop = () => {
      if (done) return; done = true; live = null; lit(false);
      tap.onaudioprocess = null; source.disconnect(); tap.disconnect(); stream.getTracks().forEach(t => t.stop());
      const rate = ctx.sampleRate; ctx.close();
      const all = new Float32Array(count); let at = 0;
      for (const p of parts) { all.set(p, at); at += p.length; }
      if (!spoke) return toast('Nothing was heard. Check the microphone.');
      transcribe(wav(all, rate), input);
    };
    tap.onaudioprocess = e => {
      const d = e.inputBuffer.getChannelData(0); parts.push(new Float32Array(d)); count += d.length;
      let sum = 0; for (const v of d) sum += v * v;
      const level = Math.sqrt(sum / d.length), seconds = d.length / ctx.sampleRate;
      floor = Math.min(floor, Math.max(level, 0.002));   // the room's own noise
      if (level > Math.max(0.012, floor * 3)) { spoke = true; quiet = 0; } else quiet += seconds;
      // stops by itself after a pause, when nothing is said, or after half a minute
      if ((spoke && quiet > 1.6) || (!spoke && quiet > 8) || count / ctx.sampleRate > 30) stop();
    };
    source.connect(tap); tap.connect(ctx.destination);
    live = { stop }; lit(true); toast('Listening… press the mic again to stop.');
  }
  // ---- speaking ----
  const german = t => /[äöüß]/i.test(t) || (t.match(/\b(ich|und|nicht|ist|der|die|das|ein|eine|du|mit|für|auf)\b/gi) || []).length >= 2;
  const plain = t => String(t || '').replace(/https?:\/\/\S+/g, '').replace(/[*_#`>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 1200);
  function hush() {
    turn++; AnnaUI.speaking = false;
    if (playing) { try { playing.stop(); } catch (e) {} playing = null; }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
  }
  // how loud Anna is right now, 0 to 1: jumps up with each sound and falls away softly, so the sun can pulse with it
  function level() {
    const now = performance.now(), passed = Math.min(0.2, (now - seen) / 1000); seen = now;
    let loud = 0;
    if (AnnaUI.speaking && playing) {
      meter.getFloatTimeDomainData(wave); let sum = 0; for (const v of wave) sum += v * v;
      loud = Math.min(1, Math.pow(Math.sqrt(sum / wave.length) * 4.5, 1.3));
    } else if (AnnaUI.speaking) loud = beat;   // the computer's own voice gives no sound to measure, only where each word starts
    beat *= Math.exp(-passed * 9);
    glow = loud > glow ? loud : glow + (loud - glow) * Math.min(1, passed * 10);
    return glow < 0.005 ? 0 : glow;
  }
  // the computer's own voice, when Speaches is not running; only voices installed here, never an online one
  function ownVoice(text, lang) {
    const synth = window.speechSynthesis; if (!synth) return;
    const voice = synth.getVoices().filter(v => v.localService && v.lang.slice(0, 2) === lang).sort((a, b) => /female|zira|hedda|katja|hazel|susan/i.test(b.name) - /female|zira|hedda|katja|hazel|susan/i.test(a.name))[0];
    if (!voice) return;
    const u = new SpeechSynthesisUtterance(text); u.voice = voice; u.lang = voice.lang; AnnaUI.speaking = true; u.onend = u.onerror = () => { AnnaUI.speaking = false; }; u.onstart = u.onboundary = () => { beat = 0.85; }; synth.speak(u);
  }
  async function say(reply) {
    const text = plain(reply); if (!text) return;
    hush(); const mine = turn, lang = german(text) ? 'de' : 'en';
    if (!(await available())) { if (mine === turn) ownVoice(text, lang); return; }
    const [model, voice] = VOICES[lang];
    try {
      const r = await ask('/v1/audio/speech', model, () => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, voice, input: text, response_format: 'wav' }) }));
      audio = audio || new AudioContext(); await audio.resume();
      const sound = await audio.decodeAudioData(await r.arrayBuffer());
      if (mine !== turn) return;   // you started talking again, or a newer reply came
      if (!meter) { meter = audio.createAnalyser(); meter.fftSize = 1024; wave = new Float32Array(meter.fftSize); meter.connect(audio.destination); }
      playing = audio.createBufferSource(); playing.buffer = sound; playing.connect(meter);
      AnnaUI.speaking = true; playing.onended = () => { if (mine === turn) AnnaUI.speaking = false; }; playing.start();
    } catch (e) { checked = 0; if (mine === turn) ownVoice(text, lang); }
  }
  return { available, record, say, hush, level, busy: () => !!live };
})();
