// Speech on your own computer through Speaches (https://github.com/speaches-ai/speaches): it turns what you say into text and
// reads Anna's replies aloud. Nothing leaves this computer. Without a running server the browser's own ways are used.
const Speech = (() => {
  const STT = 'Systran/faster-whisper-small';
  const KOKORO = 'speaches-ai/Kokoro-82M-v1.0-ONNX';
  // the English voices to choose from: what is shown, and the model and voice behind it
  const ENGLISH = { bf_emma: ['Emma (British)', KOKORO], bf_isabella: ['Isabella (British)', KOKORO], bf_alice: ['Alice (British)', KOKORO], bf_lily: ['Lily (British)', KOKORO],
    af_heart: ['Heart (American)', KOKORO], af_bella: ['Bella (American)', KOKORO], alba: ['Alba (Scottish)', 'speaches-ai/piper-en_GB-alba-medium'] };
  const englishVoice = () => (ENGLISH[anna().voice.en] ? anna().voice.en : 'alba');
  const speed = () => Math.max(0.8, Math.min(1.2, +anna().voice.speed || 1));
  let checked = 0, up = false, live = null, waiting = false, audio = null, playing = null, turn = 0, meter = null, wave = null, beat = 0, glow = 0, seen = 0, marks = [], own = null, gain = null;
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
    for (let tries = 0; ; tries++) try {
      const r = await ask('/v1/audio/transcriptions', STT, () => {
        const form = new FormData(); form.append('file', clip, 'speech.wav'); form.append('model', STT); form.append('language', (anna().voice.lang || 'en').slice(0, 2));
        return { method: 'POST', body: form };
      });
      return String((await r.json()).text || '').replace(/\[[^\]]*\]|\([^)]*\)/g, '').trim();
    } catch (e) { if (tries) { checked = 0; toast('Speaches could not turn that into text: ' + e.message); return null; } }
  }
  // how loud Anna's own sound is as it is played, for telling your voice from her echo
  function outLevel() {
    if (!meter || !AnnaUI.speaking || !playing) return 0;
    meter.getFloatTimeDomainData(wave); let sum = 0; for (const v of wave) sum += v * v;
    return Math.sqrt(sum / wave.length);
  }
  // There is no time limit: while you talk, finished stretches are cut off at a pause and turned into text one after the other.
  // records until a pause, then gives the words back. With `guard` it first listens while Anna talks: nothing is kept or timed
  // until you speak over her, which stops her (guard.onCut), or until guard.over is cleared because she has finished.
  async function record(guard) {
    if (!guard) hush();
    if (waiting) { toast('Still working on the last recording.'); return null; }
    if (!navigator.mediaDevices || !window.AudioContext) { toast('This device cannot record sound.'); return null; }
    let stream, dropped = false; live = { drop: () => { dropped = true; } };
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { live = null; toast(e.name === 'NotFoundError' ? 'No microphone was found.' : 'Microphone blocked. Allow it for GRO, and in Windows under Settings > Privacy > Microphone.'); return null; }
    if (dropped) { stream.getTracks().forEach(t => t.stop()); live = null; return null; }
    return new Promise(give => {
      const ctx = new AudioContext({ sampleRate: 16000 }), source = ctx.createMediaStreamSource(stream), tap = ctx.createScriptProcessor(2048, 1, 1);
      const parts = [], levels = []; let texts = Promise.resolve([]), fresh = false, talked = 0;
      // hands over the first `n` blocks (all of them without n) as one stretch; silence alone is not sent
      const handOver = n => {
        const take = parts.splice(0, n === undefined ? parts.length : n), all = new Float32Array(take.reduce((t, p) => t + p.length, 0)); let at = 0;
        for (const p of take) { all.set(p, at); at += p.length; }
        count -= all.length; if (!fresh || !all.length) return; fresh = parts.length > 0;
        const clip = wav(all, ctx.sampleRate); texts = texts.then(async list => list.concat([await transcribe(clip)]));
      };
      let count = 0, spoke = false, quiet = 0, floor = 1, done = false;
      let watching = !!guard, hits = 0, learned = 0, echo = 0; const recent = [];
      const stop = keep => {
        if (done) return; done = true; live = null;
        tap.onaudioprocess = null; source.disconnect(); tap.disconnect(); stream.getTracks().forEach(t => t.stop());
        if (keep && spoke) handOver();
        ctx.close();
        if (!keep) return give(null);
        if (!spoke) return give('');
        waiting = true; toast('Turning speech into text…');
        texts.then(list => { waiting = false; const heard = list.filter(t => t !== null); give(heard.length ? heard.join(' ').replace(/\s+/g, ' ').trim() : null); });
      };
      tap.onaudioprocess = e => {
        const d = e.inputBuffer.getChannelData(0); parts.push(new Float32Array(d)); count += d.length;
        let sum = 0; for (const v of d) sum += v * v;
        const level = Math.sqrt(sum / d.length), seconds = d.length / ctx.sampleRate;
        if (watching) {
          floor = Math.min(floor, Math.max(level, 0.002));   // the room's own noise
          if (!guard.over) { watching = false; if (!hits) { parts.length = 0; count = 0; } quiet = 0; (document.querySelector('.voicebar') || toast('Listening…')); return; }
          recent.push(outLevel()); if (recent.length > 4) recent.shift();
          const out = Math.max(...recent), loud = level > Math.max(0.025, floor * 4, echo * out * 1.8);
          // her first second teaches how much of her own voice reaches the microphone
          if (out > 0.01 && learned < 8) { learned++; echo = Math.max(echo, level / out); hits = 0; }
          else if (loud) hits++;
          else { hits = 0; if (out > 0.02) echo = Math.max(echo * 0.99, level / out); }
          while (parts.length > 8) count -= parts.shift().length;   // about a second, so your first word is not lost
          if (hits >= 3) { watching = false; guard.over = false; spoke = fresh = true; quiet = 0; hush(); (document.querySelector('.voicebar') || toast('Listening…')); guard.onCut(); }
          return;
        }
        // the room's own noise is the quietest moment of the last 12 seconds, so a fan that starts later is not taken for talking
        levels.push(level); if (levels.length * seconds > 12) levels.shift();
        floor = Math.max(0.002, Math.min(...levels)); const top = Math.max(...levels), steady = levels.length * seconds > 6 && top < floor * 2;   // talking always goes up and down
        if (!steady && level > Math.max(0.012, Math.min(floor * 3, floor + (top - floor) * 0.2))) { spoke = fresh = true; quiet = 0; talked += seconds; } else quiet += seconds;
        // stops by itself only after a pause: a short one after a short sentence, a longer one to think when you have a lot to say
        if ((spoke && quiet > Math.min(3, 1.6 + talked * 0.1)) || (!spoke && quiet > 8)) return stop(true);
        const length = count / ctx.sampleRate;
        if (length > 12 && quiet > 0.35) handOver();
        else if (length > 26) {   // no pause at all: cut at the quietest block of the last four seconds
          const last = Math.floor(4 / seconds), near = levels.slice(-last); handOver(parts.length - last + near.indexOf(Math.min(...near)) + 1);
        }
      };
      source.connect(tap); tap.connect(ctx.destination);
      live = { drop: () => stop(false), send: () => { if (done || watching || !spoke) return false; stop(true); return true; } }; if (!guard) (document.querySelector('.voicebar') || toast('Listening…'));
    });
  }
  const cancel = () => { if (live) live.drop(); };
  // ends the recording now and hands over what was said; false when nothing was said yet
  const finish = () => !!(live && live.send && live.send()), working = () => waiting;
  // ---- waiting for "Hey Anna" ----
  // Only a short stretch of talking is ever kept, turned into text on this computer and thrown away. Silence is never sent.
  async function watch(onText) {
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (e) { return null; }
    const ctx = new AudioContext({ sampleRate: 16000 }), source = ctx.createMediaStreamSource(stream), tap = ctx.createScriptProcessor(2048, 1, 1), step = 2048 / 16000, levels = [];
    let before = [], parts = null, loud = 0, quiet = 0, busy = false, over = false, skip = false;
    const words = async (blocks, whole) => {
      const all = new Float32Array(blocks.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of blocks) { all.set(p, at); at += p.length; }
      busy = true; let t = ''; try { const form = new FormData(); form.append('file', wav(all, ctx.sampleRate), 'speech.wav'); form.append('model', STT); form.append('language', (anna().voice.lang || 'en').slice(0, 2)); const r = await fetch(base() + '/v1/audio/transcriptions', { method: 'POST', body: form }); if (r.ok) t = String((await r.json()).text || '').replace(/\[[^\]]*\]|\([^)]*\)/g, '').trim(); } catch (e) { checked = 0; } busy = false;
      if (!over && t) onText(t, whole);
    };
    tap.onaudioprocess = e => {
      const d = new Float32Array(e.inputBuffer.getChannelData(0)); let sum = 0; for (const v of d) sum += v * v; const level = Math.sqrt(sum / d.length);
      levels.push(level); if (levels.length * step > 12) levels.shift(); const floor = Math.max(0.002, Math.min(...levels)), talk = level > Math.max(0.012, floor * 3);
      if (!parts) { before.push(d); if (before.length > 5) before.shift(); loud = talk ? loud + 1 : 0; if (loud >= 2 && !busy) { parts = before.slice(); before = []; quiet = 0; } return; }
      parts.push(d); quiet = talk ? 0 : quiet + step; const long = parts.length * step;
      // a wake word stands at the start of a sentence; someone who talks on and on is not calling her
      if (quiet > 0.8 || long > 12) { const p = parts; parts = null; loud = 0; if (long > 0.7 && !skip && !busy) words(p, true); skip = long > 12; if (quiet > 0.8) skip = false; }
    };
    source.connect(tap); tap.connect(ctx.destination);
    return () => { over = true; tap.onaudioprocess = null; source.disconnect(); tap.disconnect(); stream.getTracks().forEach(t => t.stop()); ctx.close(); };
  }
  // sound may only be played later if it was switched on by a click
  const unlock = () => { if (window.AudioContext) { audio = audio || new AudioContext(); audio.resume(); } };
  // ---- speaking ----
  // by the small everyday words, never by names: a town such as Schlüsselpfeld in an English reply stays English.
  // Only when neither language shows does the dictation language decide.
  const DE = /^(ich|und|nicht|ist|der|das|ein|eine|einen|du|dein|deine|mit|auf|es|sie|wir|ja|nein|auch|noch|heute|morgen|uhr|zu|den|dem|wird|kann|habe|hast|sind|erledigt|gerne|schön|gespeichert|alles|klar|gut)$/;
  const EN = /^(the|and|is|are|you|your|to|of|it|for|on|with|i|today|tomorrow|have|has|will|can|at|a|an|this|that|added|done|sure)$/;
  function german(t) {
    let de = 0, en = 0;
    for (const word of String(t).match(/\p{L}+/gu) || []) {
      const w = word.toLowerCase();
      if (DE.test(w) || (word === w && /[äöüß]/.test(w))) de++; else if (EN.test(w)) en++;
    }
    return de === en ? /^de/.test(anna().voice.lang || '') : de > en;
  }
  const plain = t => String(t || '').replace(/https?:\/\/\S+/g, '').replace(/[*_#`>|]+/g, '').replace(/\s+/g, ' ').trim();
  // ---- pacing: one sentence or line at a time with a breath between, and a little longer at commas ----
  const BREATH = 0.45, LINE = 0.55, COMMA = 0.2;
  function pieces(reply) {
    const out = []; let room = 1200;
    for (const line of String(reply || '').split(/\n+/)) {
      const parts = [];
      for (const bit of plain(line).split(/(?<=[.!?…]["”’')\]]?)\s+(?=["“‘'(\[]?[\p{Lu}\p{N}])/u)) {
        const before = parts[parts.length - 1];
        // "Dr. Braun", "z. B." and "26. Dezember" are not the end of a sentence
        if (before && (/(?<!\p{L})(\p{L}|Mr|Mrs|Ms|Dr|Prof|St|vs|bzw|ca|Nr|No|Str)\.$/u.test(before) || (/\d\.$/.test(before) && /^(Jan|Feb|März|Mär|Apr|Mai|Jun|Jul|Aug|Sep|Okt|Nov|Dez|Stock|Etage|Mal\b)/.test(bit)))) parts[parts.length - 1] += ' ' + bit;
        else if (bit) parts.push(bit);
      }
      parts.forEach((text, i) => { if (room <= 0) return; out.push({ text: text.slice(0, room), pause: i === parts.length - 1 ? LINE : BREATH }); room -= text.length; });
    }
    return out;
  }
  // the voice already stops briefly at a comma, colon or dash: those stops are found in the sound and drawn out
  function stretch(sound, text) {
    const marks = (text.match(/[,;:](?=\s)|\s[–—-]\s/g) || []).length;
    if (!marks) return sound;
    const d = sound.getChannelData(0), rate = sound.sampleRate, step = Math.round(rate / 100);
    let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v));
    const gaps = []; let from = -1, heard = false;
    for (let at = 0; at + step <= d.length; at += step) {
      let loud = 0; for (let i = at; i < at + step; i++) loud = Math.max(loud, Math.abs(d[i]));
      if (loud < peak * 0.03) { if (from < 0) from = at; continue; }
      if (heard && from >= 0 && at - from >= rate * 0.06) gaps.push({ mid: (from + at) >> 1, long: at - from });
      heard = true; from = -1;
    }
    const chosen = gaps.sort((a, b) => b.long - a.long).slice(0, marks).map(g => g.mid).sort((a, b) => a - b);
    if (!chosen.length) return sound;
    const extra = Math.round(rate * COMMA), made = audio.createBuffer(1, d.length + extra * chosen.length, rate), o = made.getChannelData(0);
    let read = 0, write = 0;
    for (const mid of chosen) { o.set(d.subarray(read, mid), write); write += mid - read + extra; read = mid; }
    o.set(d.subarray(read), write);
    return made;
  }
  function hush() {
    turn++; AnnaUI.speaking = false;
    if (playing) { for (const n of playing) { try { n.stop(); } catch (e) {} } playing = null; }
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
  function ownVoice(text, lang, from) {
    const synth = window.speechSynthesis; if (!synth) return Promise.resolve();
    const voice = synth.getVoices().filter(v => v.localService && v.lang.slice(0, 2) === lang).sort((a, b) => /female|zira|hedda|katja|hazel|susan/i.test(b.name) - /female|zira|hedda|katja|hazel|susan/i.test(a.name))[0];
    if (!voice) return Promise.resolve();
    const u = new SpeechSynthesisUtterance(text); u.voice = voice; u.lang = voice.lang; u.volume = loudness(); AnnaUI.speaking = true; own = { from: from || 0, t0: performance.now(), at: 0, len: text.length };
    u.onstart = u.onboundary = e => { beat = 0.85; if (own && e.charIndex) own.at = e.charIndex; };
    return new Promise(res => { u.onend = u.onerror = () => { AnnaUI.speaking = false; res(); }; synth.speak(u); });
  }
  // how loud she speaks, 0 to 1, as set in Anna's settings; the sun's glow is measured before this
  const loudness = () => { const v = anna().voice.volume; return v === undefined ? 1 : Math.max(0, Math.min(1, +v || 0)); };
  function setVolume() { if (gain) gain.gain.value = loudness(); }
  // how much of the reply has been said, 0 to 1
  function progress() {
    if (own) return AnnaUI.speaking ? own.from + (1 - own.from) * Math.min(1, Math.max(own.at, (performance.now() - own.t0) * 0.013) / own.len) : 0;
    let p = 0;
    if (audio) for (const m of marks) if (audio.currentTime >= m.at) p = m.from + (m.to - m.from) * Math.min(1, (audio.currentTime - m.at) / m.length);
    return p;
  }
  async function say(reply) {
    const list = pieces(reply); if (!list.length) return;
    hush(); marks = []; own = null; const mine = turn, lang = german(list.map(x => x.text).join(' ')) ? 'de' : 'en';
    const rest = from => list.slice(from).map(x => x.text).join(' ');
    const whole = list.reduce((t, x) => t + x.text.length, 0), part = count => list.slice(0, count).reduce((t, x) => t + x.text.length, 0) / whole;
    const chosen = englishVoice();
    if (!(await available())) { if (mine === turn) await ownVoice(rest(0), lang, 0); return; }
    const [model, voice] = lang === 'de' ? ['speaches-ai/piper-de_DE-kerstin-low', 'kerstin'] : [ENGLISH[chosen][1], chosen];
    const usual = text => ask('/v1/audio/speech', model, () => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, voice, input: text, response_format: 'wav', speed: speed() }) }));
    let n = 0, when = 0, last = null;
    try {
      // each sentence is fetched while the one before is playing, so she starts sooner too
      for (; n < list.length; n++) {
        const r = await usual(list[n].text);
        audio = audio || new AudioContext(); await audio.resume();
        const sound = stretch(await audio.decodeAudioData(await r.arrayBuffer()), list[n].text);
        if (mine !== turn) return;   // you started talking again, or a newer reply came
        if (!meter) { meter = audio.createAnalyser(); meter.fftSize = 1024; wave = new Float32Array(meter.fftSize); gain = audio.createGain(); meter.connect(gain); gain.connect(audio.destination); }
        setVolume();
        const node = audio.createBufferSource(); node.buffer = sound; node.connect(meter);
        last = new Promise(done => { node.onended = done; });
        when = Math.max(audio.currentTime + 0.02, when); node.start(when); marks.push({ at: when, length: sound.duration, from: part(n), to: part(n + 1) }); when += sound.duration + list[n].pause;
        (playing = playing || []).push(node); AnnaUI.speaking = true;
      }
    } catch (e) {
      checked = 0; if (mine !== turn) return;
      if (last) await last;
      if (mine === turn) await ownVoice(rest(n), lang, part(n));
      return;
    }
    await last; if (mine === turn) AnnaUI.speaking = false;
  }
  const voices = () => Object.entries(ENGLISH).map(([id, v]) => [id, v[0]]);
  return { watch, voices, englishVoice, speed, available, record, cancel, finish, working, unlock, say, hush, level, progress, setVolume };
})();
