// 音を出す・録る。同時に動かないよう、必ずここを通す。録った声は端末の外に送らない。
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
/** 音を出す・録るを始めるたびに増える番号。待っている間に別の操作が始まったかを調べる */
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
  turn++; hush(); live?.stop('stopped');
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
  turn++; hush(); live?.stop('stopped');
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

/** 画面が隠れたら、鳴っている音と録音を止める */
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) { hush(); live?.stop('stopped'); } });
