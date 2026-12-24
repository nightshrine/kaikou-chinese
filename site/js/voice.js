// 音を出す・録る・聞き取る。3 つが同時に動かないよう、必ずここを通す。
import { contour } from './pitch.js';

const abortError = () => new DOMException('stopped', 'AbortError');
export const isAbort = e => e?.name === 'AbortError';
const wait = (ms, sig) => new Promise((ok, ng) => { if (sig?.aborted) return ng(abortError()); const t = setTimeout(() => { sig?.removeEventListener('abort', f); ok(); }, ms), f = () => { clearTimeout(t); ng(abortError()); }; sig?.addEventListener('abort', f, { once: true }); });
export { wait };

/* ---------- 再生 ---------- */
const el = typeof Audio === 'undefined' ? null : new Audio();
if (el) { el.preload = 'auto'; el.preservesPitch = true; el.webkitPreservesPitch = true; }
const blobs = new Map();
let playing = null, turn = 0;
/** 音を出す・録る・聞き取るを始めるたびに増える番号。待っている間に別の操作が始まったかを調べる */
export const turnNo = () => turn;

/** iPhone では、鳴らすときと録るときで音の出口が変わる。鳴らす前に再生用へ、録る前に自動へ切り替える */
const session = type => { try { if (navigator.audioSession && navigator.audioSession.type !== type) navigator.audioSession.type = type; } catch { /* 未対応なら何もしない */ } };
let open = false;
/** ボタンを押した瞬間に呼ぶ。iPhone は、一度も押されていない再生を自動では鳴らさない */
export function unlock() {
  if (open || !el || playing) return;
  el.src = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA==';
  el.play().then(() => { open = true; }, () => { /* 鳴らせなくても、あとでボタンから鳴らせる */ });
}

export function preload(url) {
  if (!url || blobs.has(url)) return;
  blobs.set(url, null);
  fetch(url).then(r => { if (!r.ok) throw 0; return r.blob(); }).then(b => {
    blobs.set(url, URL.createObjectURL(b));
    if (blobs.size > 160) for (const [k, v] of blobs) { if (v && k !== url && el.src !== v) { URL.revokeObjectURL(v); blobs.delete(k); break; } }
  }).catch(() => blobs.delete(url));
}

export function hush() { const p = playing; playing = null; if (el && !el.paused) el.pause(); p?.done('stopped'); }

/** 鳴り終わると 'ended'、別の音で止まると 'stopped'、鳴らせないと 'failed' を返す（例外は投げない） */
export function play(url, { rate = 1, sig, onstart } = {}) {
  turn++; hush(); stopListening(); live?.stop('stopped');
  return new Promise(res => {
    if (!el || sig?.aborted) return res('stopped');
    const me = { done(r) { clearTimeout(guard); el.onended = el.onerror = null; sig?.removeEventListener('abort', off); if (playing === me) playing = null; res(r); } };
    const off = () => hush();
    let guard = setTimeout(() => me.done('failed'), 15000); // 通信が止まっても画面を固めない
    playing = me; session('playback'); sig?.addEventListener('abort', off, { once: true });
    el.onended = () => me.done('ended'); el.onerror = () => me.done('failed');
    el.src = blobs.get(url) || url; el.playbackRate = el.defaultPlaybackRate = rate;
    el.play().then(() => { if (playing === me) onstart?.(); }, e => { if (playing === me) me.done(e?.name === 'NotAllowedError' ? 'blocked' : 'failed'); });
  });
}

/* ---------- 録音 ---------- */
let ctx = null, live = null;
export const canRecord = () => !!(navigator.mediaDevices?.getUserMedia && (window.AudioContext || window.webkitAudioContext));

/** 話し終わると自動で止まる。{ x, sr } か、{ err } を返す */
export async function record({ max = 5, sig, onlevel, onready } = {}) {
  turn++; hush(); stopListening(); live?.stop('stopped');
  if (!canRecord()) return { err: 'unsupported' };
  session('auto');
  let stream;
  const me = { stopped: null, stop(r = 'manual') { this.stopped ||= r; this.fin?.(); } };
  live = me;
  const off = () => me.stop('abort'); sig?.addEventListener('abort', off, { once: true });
  const free = () => { stream?.getTracks().forEach(t => t.stop()); sig?.removeEventListener('abort', off); if (live === me) live = null; };
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 } });
  } catch (e) { free(); return { err: e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'denied' : e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError' ? 'nomic' : e?.name === 'NotReadableError' ? 'busy' : 'failed' }; }
  if (me.stopped) { free(); return { err: me.stopped === 'abort' ? 'abort' : 'stopped' }; }
  try {
    if (!ctx || ctx.state === 'closed') ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 1500))]);
    if (ctx.state !== 'running') throw new Error('ctx');
    if (!ctx._w) { await ctx.audioWorklet.addModule('js/rec-worklet.js'); ctx._w = true; }
    const src = ctx.createMediaStreamSource(stream), node = new AudioWorkletNode(ctx, 'tap', { numberOfOutputs: 1 }), mute = ctx.createGain();
    mute.gain.value = 0; src.connect(node).connect(mute).connect(ctx.destination);
    const parts = [], sr = ctx.sampleRate; let n = 0, floor = 0.02, spoke = 0, quiet = 0, hot = 0;
    const r = await new Promise(res => {
      let guard = setTimeout(() => res('dead'), (max + 3) * 1000);
      me.fin = () => { clearTimeout(guard); res(me.stopped); };
      if (me.stopped) return me.fin();
      stream.getAudioTracks()[0].addEventListener('ended', () => me.stop('lost'));
      node.port.onmessage = ({ data }) => {
        if (me.stopped) return;
        parts.push(data); n += data.length;
        let e = 0; for (const v of data) e += v * v; e = Math.sqrt(e / data.length);
        const dt = data.length / sr; if (e < floor) floor = e; else floor += (e - floor) * 0.004;
        const on = e > Math.max(0.01, floor * 3.2);
        if (on) { hot += dt; quiet = 0; if (hot > 0.08) spoke += dt; } else { hot = 0; if (spoke > 0.12) quiet += dt; }
        onlevel?.(Math.min(1, e * 6), spoke > 0.12);
        if (quiet > 0.75) me.stop('auto'); else if (n / sr >= max) me.stop('max');
      };
      onready?.();
    });
    node.port.onmessage = null; src.disconnect(); node.disconnect(); mute.disconnect(); free();
    if (r === 'abort') return { err: 'abort' }; if (r === 'stopped') return { err: 'stopped' }; if (!n) return { err: r === 'lost' ? 'lost' : 'dead' };
    const x = new Float32Array(n); let o = 0; for (const p of parts) { x.set(p, o); o += p.length; }
    return { x, sr, end: r };
  } catch { free(); return { err: 'failed' }; }
}
export const stopRecording = () => live?.stop('manual');

/** 録音を聞き返すための wav */
export function toWav(x, sr) {
  let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v)); const g = pk > 0.001 ? Math.min(12, 0.85 / pk) : 1;
  const b = new DataView(new ArrayBuffer(44 + x.length * 2)), w = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); b.setUint32(4, 36 + x.length * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, sr, true); b.setUint32(28, sr * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i] * g)) * 32767, true);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
export const analyse = r => contour(r.x, r.sr);

/* ---------- 音声認識 ---------- */
const SR = typeof window === 'undefined' ? null : window.SpeechRecognition || window.webkitSpeechRecognition;
export const asr = { ok: !!SR, fails: 0, why: SR ? null : 'unsupported' };
/** 続けて 2 回つまずいたら、この練習の間は使わない */
const stumble = why => { if (++asr.fails >= 2) { asr.ok = false; asr.why = why; } };
/** 練習を始めるたびに、もう一度試せる状態へ戻す（通信や許可は後から直ることがある） */
export function retryAsr() { asr.fails = 0; if (SR && asr.why !== 'unsupported' && asr.why !== 'language-not-supported') { asr.ok = true; asr.why = null; } }
let rec = null;
export function stopListening() { rec?.cancel(); }
export function finishListening() { rec?.finish(); }

/** 中国語として聞き取る。{ alts: [...], first(話し始めまでの ms) } か { err } */
export function listen({ sig, max = 9000, onpart, onready } = {}) {
  turn++; hush(); stopListening(); live?.stop('stopped');
  return new Promise(res => {
    const C = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!C) { asr.ok = false; asr.why = 'unsupported'; return res({ err: 'unsupported' }); }
    let r; try { r = new C(); } catch { asr.ok = false; asr.why = 'unsupported'; return res({ err: 'unsupported' }); }
    session('auto'); r.lang = 'zh-CN'; r.interimResults = true; r.maxAlternatives = 5; r.continuous = false;
    const t0 = performance.now(); let first = null, alts = [], part = '', over = false, ended = false, started = false, g1 = 0, g2 = 0, g3 = 0;
    const fin = v => { if (over) return; over = true; clearTimeout(g1); clearTimeout(g2); clearTimeout(g3); sig?.removeEventListener('abort', off); if (rec === me) rec = null; r.onresult = r.onerror = r.onend = r.onstart = r.onspeechstart = null; if (!ended) try { r.abort(); } catch { /* 止まっていれば何もしない */ } res(v); };
    const out = () => { const a = alts.length ? alts : part ? [part] : []; if (a.length) { asr.fails = 0; fin({ alts: a, first: first ?? performance.now() - t0 }); } else fin({ err: 'nospeech' }); };
    const me = { cancel: () => fin({ err: 'stopped' }), finish: () => { try { r.stop(); } catch { /* 開始前 */ } setTimeout(out, 1200); } };
    const off = () => fin({ err: 'abort' }); sig?.addEventListener('abort', off, { once: true });
    if (sig?.aborted) return fin({ err: 'abort' });
    g2 = setTimeout(() => { if (!started) { stumble('dead'); fin({ err: 'dead' }); } }, asr.began ? 6000 : 25000); // 初回は、許可の確認に答える時間を待つ
    rec = me;
    r.onstart = () => { started = asr.began = true; g1 = setTimeout(() => me.finish(), max); onready?.(); }; r.onspeechstart = () => { first ??= performance.now() - t0; };
    r.onresult = e => {
      let f = '', p = ''; const list = [];
      for (let i = 0; i < e.results.length; i++) { const q = e.results[i]; if (q.isFinal) { f += q[0].transcript; for (let k = 0; k < q.length; k++) list.push(q[k].transcript); } else p += q[0].transcript; }
      first ??= performance.now() - t0; part = f + p; onpart?.(part);
      clearTimeout(g3); g3 = setTimeout(() => me.finish(), 2200); // 自分で終わらないブラウザがあるので、言葉が増えなくなったら締める
      if (f) { alts = e.results.length > 1 ? [f, ...list] : list; if (!p) out(); }
    };
    r.onerror = e => {
      const k = e.error; if (k === 'no-speech') return out(); if (k === 'aborted') return fin({ err: 'stopped' });
      if (k === 'not-allowed' || k === 'service-not-allowed') { asr.ok = false; asr.why = k; return fin({ err: 'denied' }); }
      if (k === 'language-not-supported') { asr.ok = false; asr.why = k; return fin({ err: 'unsupported' }); }
      if (k === 'audio-capture') return fin({ err: 'nomic' });
      stumble(k); fin({ err: 'network' });
    };
    r.onend = () => { ended = true; out(); };
    try { r.start(); } catch { stumble('failed'); fin({ err: 'failed' }); }
  });
}

/** 画面が隠れたら、鳴っている音と録音を止める */
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) { hush(); live?.stop('stopped'); stopListening(); } });
