// 声の高さ（F0）の抽出と、声調の形の比較。DOM に依存しない（node のテストからも使う）。

/** 平均をとりながら約 12kHz まで間引く */
function decimate(x, sr) {
  const k = Math.max(1, Math.floor(sr / 11000));
  if (k === 1) return { x, sr };
  const n = Math.floor(x.length / k), y = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < k; j++) s += x[i * k + j]; y[i] = s / k; }
  return { x: y, sr: sr / k };
}

export const HOP = 0.01;

/**
 * YIN 法。10ms ごとに { hz(無声なら 0), rms } を返す。
 */
export function track(input, sampleRate, { fmin = 65, fmax = 520, thr = 0.18 } = {}) {
  const { x, sr } = decimate(input, sampleRate);
  const hop = Math.round(sr * HOP), W = Math.round(sr * 0.032);
  const tmin = Math.max(2, Math.floor(sr / fmax)), tmax = Math.ceil(sr / fmin);
  const n = Math.max(0, Math.floor((x.length - W - tmax) / hop) + 1);
  const hz = new Float32Array(n), rms = new Float32Array(n), ap = new Float32Array(n).fill(1);
  const d = new Float32Array(tmax + 2);
  for (let f = 0; f < n; f++) {
    const o = f * hop;
    let e = 0, m = 0;
    for (let i = 0; i < W; i++) m += x[o + i];
    m /= W;
    for (let i = 0; i < W; i++) { const v = x[o + i] - m; e += v * v; }
    rms[f] = Math.sqrt(e / W);
    if (rms[f] < 1e-4) continue;
    let run = 0, best = -1, bv = 1e9;
    d[0] = 1;
    for (let t = 1; t <= tmax + 1; t++) {
      let s = 0;
      for (let i = 0; i < W; i++) { const v = x[o + i] - x[o + i + t]; s += v * v; }
      run += s;
      d[t] = run > 0 ? (s * t) / run : 1;
    }
    for (let t = tmin; t <= tmax; t++) {
      if (d[t] < thr) { while (t + 1 <= tmax && d[t + 1] < d[t]) t++; best = t; bv = d[t]; break; }
    }
    if (best < 0) for (let t = tmin; t <= tmax; t++) if (d[t] < bv) { bv = d[t]; best = t; }
    ap[f] = bv;
    if (bv > 0.32) continue;
    const a = d[best - 1], b = d[best], c = d[best + 1], q = a - 2 * b + c;
    const tt = q ? best + 0.5 * (a - c) / q : best;
    hz[f] = sr / (Math.abs(tt - best) <= 1 ? tt : best);
  }
  return { hz, rms, ap };
}

const med = a => { const b = [...a].sort((p, q) => p - q); return b.length ? b[b.length >> 1] : 0; };
export const st = hz => 12 * Math.log2(hz / 100);
export const median = med;

/**
 * 発話の区間を取り出し、半音単位のなめらかな曲線にする。
 * 返り値 null のときは why に理由が入る（silent / short / unvoiced）。
 */
export function contour(input, sampleRate) {
  const { hz, rms } = track(input, sampleRate);
  const n = hz.length;
  if (n < 5) return { ok: false, why: 'short' };
  const pk = Math.max(...rms);
  if (pk < 0.006) return { ok: false, why: 'silent' };
  const floor = [...rms].sort((a, b) => a - b)[Math.floor(n * 0.1)];
  const gate = Math.max(pk * 0.06, Math.min(floor * 2.5, pk * 0.35));
  let v = new Array(n).fill(null);
  for (let i = 0; i < n; i++) if (hz[i] > 0 && rms[i] > gate) v[i] = st(hz[i]);
  // 短い有声区間（雑音やクリック）を捨てる
  const runs = [];
  for (let i = 0; i < n;) { if (v[i] == null) { i++; continue; } let j = i; while (j < n && v[j] != null) j++; runs.push([i, j]); i = j; }
  for (const [a, b] of runs) if (b - a < 4) for (let i = a; i < b; i++) v[i] = null;
  let all = v.filter(q => q != null);
  if (all.length < 8) return { ok: false, why: pk < 0.02 ? 'silent' : 'unvoiced' };
  // 1 オクターブの取り違えを直す
  const c = med(all);
  for (let i = 0; i < n; i++) if (v[i] != null) { while (v[i] - c > 10.5) v[i] -= 12; while (v[i] - c < -13) v[i] += 12; }
  let last = null;
  for (let i = 0; i < n; i++) {
    if (v[i] == null) continue;
    if (last != null && i - last <= 3) {
      if (v[i] - v[last] > 8.5) v[i] -= 12; else if (v[i] - v[last] < -8.5 && v[i] - c < -8) v[i] += 12;
    }
    last = i;
  }
  const s = v.map((q, i) => { if (q == null) return null; const w = []; for (let k = -2; k <= 2; k++) if (v[i + k] != null) w.push(v[i + k]); return med(w); });
  let a = s.findIndex(q => q != null), b = n - 1; while (s[b] == null) b--;
  // 大きく離れた雑音の島を切り落とす（600ms 以上の空白があれば、長い側を残す）
  const seg = []; let p = a, lastV = a;
  for (let i = a; i <= b; i++) if (s[i] != null) { if (i - lastV > 60) { seg.push([p, lastV]); p = i; } lastV = i; }
  seg.push([p, lastV]);
  const cnt = ([x0, x1]) => { let k = 0; for (let i = x0; i <= x1; i++) if (s[i] != null) k++; return k; };
  [a, b] = seg.reduce((x0, x1) => cnt(x1) > cnt(x0) ? x1 : x0);
  const out = s.slice(a, b + 1);
  all = out.filter(q => q != null);
  if (all.length < 8) return { ok: false, why: 'unvoiced' };
  return { ok: true, v: out, start: a, rms: Array.from(rms.slice(a, b + 1)), med: med(all), voiced: all.length / out.length, peak: pk };
}

/** 途切れを直線でつないで n 点にする */
export function resample(v, n) {
  const f = v.slice(); let l = -1;
  for (let i = 0; i < f.length; i++) if (f[i] != null) { if (l >= 0 && i - l > 1) for (let k = l + 1; k < i; k++) f[k] = f[l] + (f[i] - f[l]) * (k - l) / (i - l); l = i; }
  const a = f.findIndex(q => q != null);
  for (let i = 0; i < a; i++) f[i] = f[a];
  for (let i = l + 1; i < f.length; i++) f[i] = f[l];
  const o = [];
  for (let i = 0; i < n; i++) { const p = i * (f.length - 1) / (n - 1), k = Math.floor(p); o.push(k + 1 < f.length ? f[k] + (f[k + 1] - f[k]) * (p - k) : f[k]); }
  return o;
}
