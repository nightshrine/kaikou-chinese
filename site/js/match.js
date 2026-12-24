// 音声認識が返した漢字を、目標の文と「音」で比べる。漢字が違っても音が同じなら正解にする。
let R = null; // 漢字 → [[base, tone], ...]
export function setTable(t) { R = new Map(); for (const k in t) for (const c of t[k]) { if (!R.has(c)) R.set(c, []); R.get(c).push([k.slice(0, -1), +k.slice(-1)]); } }
const D = '零一二三四五六七八九';
function num(s) {
  let n = parseInt(s, 10); if (s.length > 4 || (s.length > 1 && s[0] === '0')) return [...s].map(c => D[c]).join('');
  if (n === 0) return '零'; let o = '', z = false;
  for (const [v, u] of [[1000, '千'], [100, '百'], [10, '十'], [1, '']]) { const q = Math.floor(n / v); n %= v; if (q) { o += (z ? '零' : '') + (v === 10 && q === 1 && !o ? '' : D[q]) + u; z = false; } else if (o && n) z = true; }
  return o;
}
export function normalize(s) {
  s = String(s || '').normalize('NFKC').replace(/(\d+):00/g, '$1点').replace(/2(?=[个杯位瓶碗点])/g, m => m).replace(/(^|\D)2(?=[个杯位瓶碗])/g, '$1两').replace(/\d+/g, num);
  s = s.replace(/您/g, '你').replace(/(哪|那|这)[儿兒]/g, '$1里').replace(/(点|会|玩|事)[儿兒]/g, '$1').replace(/二(?=[个杯位瓶碗])/g, '两').replace(/wi-?fi/gi, '无线网');
  return s.replace(/[^\u4e00-\u9fff]/g, '').replace(/^[嗯呃额哦噢啊唔]+/, '');
}
const PAIR = [['zh', 'z'], ['ch', 'c'], ['sh', 's'], ['zh', 'j'], ['ch', 'q'], ['sh', 'x'], ['b', 'p'], ['d', 't'], ['g', 'k'], ['j', 'q'], ['zh', 'ch'], ['z', 'c'], ['r', 'l'], ['f', 'h'], ['n', 'l']];
const cut = b => { const m = /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw]?)(.*)$/.exec(b); return [m[1], m[2]]; };
/** 日本語話者が取り違えやすい音どうしか。取り違えの種類（表示用）を返す */
export function near(a, b) {
  if (a === b) return null; const [i, f] = cut(a), [j, g] = cut(b);
  if (f === g) for (const [p, q] of PAIR) if ((i === p && j === q) || (i === q && j === p)) return [p, q];
  if (i === j && f.replace(/ng$/, 'n') === g.replace(/ng$/, 'n')) return ['n', 'ng'];
  const jqx = 'jqxy'.includes(i) && i; if (i === j && !jqx && ((f === 'u' && g === 'v') || (f === 'v' && g === 'u'))) return ['u', 'ü'];
  return null;
}
function cost(t, c) {
  const rs = R.get(c); if (!rs) return [1, 'miss', null]; let best = [1, 'miss', rs[0]];
  for (const r of rs) {
    let k; if (r[0] === t.b) k = (r[1] === t.c || r[1] === t.t || r[1] === 5 || t.c === 5) ? [0, 'ok', r] : [0.25, 'tone', r];
    else if (near(t.b, r[0])) k = [0.6, 'near', r]; else continue;
    if (k[0] < best[0]) best = k;
  }
  return best;
}
const NEG = '不没别';
/** target: [{h, b, c(元の声調), t(実際の声調)}] */
export function compare(target, heard) {
  const h = [...normalize(heard)], n = target.length, m = h.length;
  const E = Array.from({ length: n + 1 }, () => new Float64Array(m + 1)), P = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  for (let i = 1; i <= n; i++) { E[i][0] = i; P[i][0] = 1; } for (let j = 1; j <= m; j++) { E[0][j] = j * 0.7; P[0][j] = 2; }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const s = E[i - 1][j - 1] + cost(target[i - 1], h[j - 1])[0] * 1.2, d = E[i - 1][j] + 1, a = E[i][j - 1] + 0.7;
    if (s <= d && s <= a) { E[i][j] = s; P[i][j] = 0; } else if (d <= a) { E[i][j] = d; P[i][j] = 1; } else { E[i][j] = a; P[i][j] = 2; }
  }
  const syl = new Array(n), extra = []; let i = n, j = m;
  while (i || j) {
    if (i && j && P[i][j] === 0) { const [, k, r] = cost(target[i - 1], h[j - 1]); syl[i - 1] = { k, r, c: h[j - 1] }; i--; j--; }
    else if (i && (P[i][j] === 1 || !j)) { syl[i - 1] = { k: 'miss', r: null, c: null }; i--; } else { extra.unshift(h[j - 1]); j--; }
  }
  const w = { ok: 1, tone: 0.75, near: 0.4, miss: 0 };
  let score = n ? syl.reduce((q, s) => q + w[s.k], 0) / n : 0; score = Math.max(0, score - extra.length * 0.5 / Math.max(n, 3));
  // 否定語が増えた・抜けた場合は意味が逆になるので通さない
  const flip = extra.some(c => NEG.includes(c)) || target.some((t, q) => NEG.includes(t.h) && syl[q].k === 'miss');
  const misses = syl.filter(s => s.k === 'miss').length;
  const pass = !flip && score >= 0.8 && (n > 4 ? misses <= 1 : misses === 0);
  return { score, pass, flip, syl, extra, heard: h.join('') };
}
/** 候補（認識の別案 × 許される言い方）から、いちばん良い組み合わせを選ぶ */
export function best(targets, heards) {
  let b = null; for (const [ti, t] of targets.entries()) for (const x of heards) { const r = compare(t, x); r.ti = ti; if (!b || (r.pass && !b.pass) || (r.pass === b.pass && r.score > b.score + 1e-9)) b = r; }
  return b;
}
