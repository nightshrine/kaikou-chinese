// 自分の声の高さの動きが、どの声調の並びに近いかを調べる。
// 手本の平均の形（型紙）それぞれと、時間のずれと声域の広さの違いを吸収しながら比べる。
import { resample } from './pitch.js';

export const N = 30;
// k: 声域の広さをどこまでそろえるか、m: いちばん近い声調との差をどこまで許すか。
// tools/eval_tone.mjs で、正しい発音の合格率と取り違えの率を見比べて決めた値
const Q = globalThis.__tone || { k: 0.7, m: 1.4 };
let T = {}; // "2-4" → N 点の曲線（平均 0、半音）
export function setTemplates(t) { T = t; }
const mean = a => a.reduce((p, q) => p + q, 0) / a.length;

/** 帯つきの DTW。x を t に合わせたときの、1 点あたりの二乗のずれ */
export function dtw(x, t, band = 5) {
  const n = x.length; let p = new Float64Array(n + 1).fill(1e9); p[0] = 0;
  for (let i = 1; i <= n; i++) {
    const c = new Float64Array(n + 1).fill(1e9);
    for (let j = Math.max(1, i - band); j <= Math.min(n, i + band); j++) { const d = (x[i - 1] - t[j - 1]) ** 2; c[j] = d + Math.min(p[j - 1], p[j] + 0.35, c[j - 1] + 0.35); }
    p = c;
  }
  return p[n] / n;
}
export function shape(v) { const r = resample(v, N), m = mean(r); return { z: r.map(q => q - m), m }; }

/** z: 平均 0 の曲線、lv: 自分のふだんの高さとの差（分からなければ null） */
export function rank(z, syl, lv = null) {
  const sd = Math.sqrt(mean(z.map(q => q * q))), out = [];
  for (const k in T) {
    if (k.split('-').length !== syl) continue; const t = T[k].v, ts = Math.sqrt(mean(t.map(q => q * q)));
    // 声域の広さの違いをならす。もともと平らな型には合わせない
    const s = Math.min(1.7, Math.max(0.6, ts / Math.max(sd, 0.35))), a = ts < 1.2 ? 1 : 1 - Q.k + Q.k * s;
    let d = Math.sqrt(dtw(z.map(q => q * a), t)); if (lv != null) d += Math.min(1.2, Math.abs(Math.max(-6, Math.min(6, lv)) - T[k].lv) * (syl === 1 ? 0.22 : 0.06));
    out.push([k, d]);
  }
  return out.sort((a, b) => a[1] - b[1]);
}

/** c: pitch.contour の結果、want: 目標の声調の並び、ref: 自分の声のふだんの高さ */
export function judge(c, want, ref = null) {
  const { z, m } = shape(c.v), key = want.join('-'), r = rank(z, want.length, ref == null ? null : m - ref), me = r.find(e => e[0] === key), hi = Math.max(...z), lo = Math.min(...z);
  const lv = ref == null ? null : m - ref;
  // 高さがほとんど動いていない。1 声は平ら、単独の 3 声は低く平らでよい
  const flat = hi - lo < 1.8 && !/^1(-1)?$/.test(key) && !(key === '3' && (lv == null || lv < -1.5));
  const ok = !!me && !flat && me[1] < 3.2 && (r[0][0] === key || me[1] <= r[0][1] * Q.m + 0.05);
  const heard = (flat ? (want.length === 1 ? '1' : '1-1') : ok ? key : r.find(e => e[0] !== key)?.[0] || key).split('-').map(Number);
  return { ok, flat, heard, d: me?.[1], rank: r, shift: m - c.med };
}
const FIX = { 1: '高い所で、動かさずに保ってください。', 2: '低めから始めて、終わりまで上げ続けてください。', 3: 'もっと低く抑えてください。上げようとしなくてかまいません。', 4: '高い所から始めて、下まで一気に落としてください。', 5: '力を抜いて、短く軽く添えてください。' };
export function advise(j, want) {
  if (j.flat) return '高さがあまり動いていません。大げさに感じるくらい、上下の幅を広げてください。';
  const i = want.findIndex((t, k) => t !== j.heard[k]); if (i < 0) return '手本と聞き比べて、もう一度言ってください。';
  return (want.length > 1 ? `${i + 1} つ目の音節：` : '') + FIX[want[i]];
}
