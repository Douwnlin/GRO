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
  function wav(samples, rate) {
    const b = new DataView(new ArrayBuffer(44 + samples.length * 2)), text = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
    text(0, 'RIFF'); b.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
    b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); text(36, 'data'); b.setUint32(40, samples.length * 2, true);
    samples.forEach((v, i) => b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
    return new Blob([b], { type: 'audio/wav' });
  }
  // the words that were heard: '' when nothing was said, null when something went wrong (already reported)
  async function transcribe(clip) {
    waiting = true; toast('Turning speech into text…');
    let said = null;
    try {
      const r = await ask('/v1/audio/transcriptions', STT, () => {
        const form = new FormData(); form.append('file', clip, 'speech.wav'); form.append('model', STT); form.append('language', (anna().voice.lang || 'en').slice(0, 2));
        return { method: 'POST', body: form };
      });
      said = String((await r.json()).text || '').replace(/\[[^\]]*\]|\([^)]*\)/g, '').trim();
    } catch (e) { checked = 0; toast('Speaches could not turn that into text: ' + e.message); }
    waiting = false; return said;
  }
  // records until a pause, then gives the words back
  async function record() {
    hush();
    if (waiting) { toast('Still working on the last recording.'); return null; }
    if (!navigator.mediaDevices || !window.AudioContext) { toast('This device cannot record sound.'); return null; }
    let stream, dropped = false; live = { drop: () => { dropped = true; } };
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { live = null; toast(e.name === 'NotFoundError' ? 'No microphone was found.' : 'Microphone blocked. Allow it for GRO, and in Windows under Settings > Privacy > Microphone.'); return null; }
    if (dropped) { stream.getTracks().forEach(t => t.stop()); live = null; return null; }
    return new Promise(give => {
      const ctx = new AudioContext({ sampleRate: 16000 }), source = ctx.createMediaStreamSource(stream), tap = ctx.createScriptProcessor(4096, 1, 1);
      const parts = []; let count = 0, spoke = false, quiet = 0, floor = 1, done = false;
      const stop = keep => {
        if (done) return; done = true; live = null;
        tap.onaudioprocess = null; source.disconnect(); tap.disconnect(); stream.getTracks().forEach(t => t.stop());
        const rate = ctx.sampleRate; ctx.close();
        if (!keep) return give(null);
        if (!spoke) return give('');
        const all = new Float32Array(count); let at = 0;
        for (const p of parts) { all.set(p, at); at += p.length; }
        transcribe(wav(all, rate)).then(give);
      };
      tap.onaudioprocess = e => {
        const d = e.inputBuffer.getChannelData(0); parts.push(new Float32Array(d)); count += d.length;
        let sum = 0; for (const v of d) sum += v * v;
        const level = Math.sqrt(sum / d.length), seconds = d.length / ctx.sampleRate;
        floor = Math.min(floor, Math.max(level, 0.002));   // the room's own noise
        if (level > Math.max(0.012, floor * 3)) { spoke = true; quiet = 0; } else quiet += seconds;
        // stops by itself after a pause, when nothing is said, or after half a minute
        if ((spoke && quiet > 1.6) || (!spoke && quiet > 8) || count / ctx.sampleRate > 30) stop(true);
      };
      source.connect(tap); tap.connect(ctx.destination);
      live = { drop: () => stop(false) }; toast('Listening…');
    });
  }
  const cancel = () => { if (live) live.drop(); };
  // sound may only be played later if it was switched on by a click
  const unlock = () => { if (window.AudioContext) { audio = audio || new AudioContext(); audio.resume(); } };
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
    const synth = window.speechSynthesis; if (!synth) return Promise.resolve();
    const voice = synth.getVoices().filter(v => v.localService && v.lang.slice(0, 2) === lang).sort((a, b) => /female|zira|hedda|katja|hazel|susan/i.test(b.name) - /female|zira|hedda|katja|hazel|susan/i.test(a.name))[0];
    if (!voice) return Promise.resolve();
    const u = new SpeechSynthesisUtterance(text); u.voice = voice; u.lang = voice.lang; AnnaUI.speaking = true; u.onstart = u.onboundary = () => { beat = 0.85; };
    return new Promise(res => { u.onend = u.onerror = () => { AnnaUI.speaking = false; res(); }; synth.speak(u); });
  }
  async function say(reply) {
    const text = plain(reply); if (!text) return;
    hush(); const mine = turn, lang = german(text) ? 'de' : 'en';
    if (!(await available())) { if (mine === turn) await ownVoice(text, lang); return; }
    const [model, voice] = VOICES[lang];
    try {
      const r = await ask('/v1/audio/speech', model, () => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, voice, input: text, response_format: 'wav' }) }));
      audio = audio || new AudioContext(); await audio.resume();
      const sound = await audio.decodeAudioData(await r.arrayBuffer());
      if (mine !== turn) return;   // you started talking again, or a newer reply came
      if (!meter) { meter = audio.createAnalyser(); meter.fftSize = 1024; wave = new Float32Array(meter.fftSize); meter.connect(audio.destination); }
      playing = audio.createBufferSource(); playing.buffer = sound; playing.connect(meter);
      AnnaUI.speaking = true;
      await new Promise(res => { playing.onended = () => { if (mine === turn) AnnaUI.speaking = false; res(); }; playing.start(); });
    } catch (e) { checked = 0; if (mine === turn) await ownVoice(text, lang); }
  }
  return { available, record, cancel, unlock, say, hush, level };
})();
