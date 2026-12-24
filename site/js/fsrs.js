// FSRS-6（間隔反復）の既定パラメータによる実装。式は open-spaced-repetition/py-fsrs（MIT）に合わせた。
const W = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542];
const DECAY = -W[20], FACTOR = 0.9 ** (1 / DECAY) - 1;
const clampD = d => Math.min(Math.max(d, 1), 10), clampS = s => Math.min(Math.max(s, 0.001), 36500);
const d0 = g => W[4] - Math.exp(W[5] * (g - 1)) + 1;
export const DAY = 86400000;

export const retrievability = (days, s) => (1 + FACTOR * Math.max(0, days) / s) ** DECAY;
export const interval = (s, want = 0.9) => Math.min(Math.max(Math.round(s / FACTOR * (want ** (1 / DECAY) - 1)), 1), 365);

/** m = {s, d} | null, days = 前回からの経過日数, g = 1..4 → 新しい {s, d} */
export function next(m, days, g) {
  if (!m) return { s: clampS(W[g - 1]), d: clampD(d0(g)) };
  const { s, d } = m; let ns;
  if (days < 1) {
    let k = Math.exp(W[17] * (g - 3 + W[18])) * s ** -W[19];
    if (g >= 2) k = Math.max(k, 1);
    ns = s * k;
  } else {
    const r = retrievability(days, s);
    ns = g === 1
      ? Math.min(W[11] * d ** -W[12] * ((s + 1) ** W[13] - 1) * Math.exp((1 - r) * W[14]), s / Math.exp(W[17] * W[18]))
      : s * (1 + Math.exp(W[8]) * (11 - d) * s ** -W[9] * (Math.exp((1 - r) * W[10]) - 1) * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1));
  }
  const nd = W[7] * d0(4) + (1 - W[7]) * (d + (10 - d) * -(W[6] * (g - 3)) / 9);
  return { s: clampS(ns), d: clampD(nd) };
}
