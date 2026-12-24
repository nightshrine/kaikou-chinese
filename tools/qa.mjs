// 合成した音声が、表示している声調どおりに聞こえる形かを 1 音節ずつ検査する
import fs from 'fs'; import { track, st } from '../site/js/pitch.js'; import { readWav } from './wav.mjs';
const mean = a => a.reduce((p, q) => p + q, 0) / a.length;
/** 音節ごとの [始め, 中, 終わり, 最低, 最高]（半音, 100Hz 基準）。声の出ていない音節は null */
export function features(wav, syl) {
  const { x, sr } = readWav(wav); const { hz, rms } = track(x, sr); const pk = Math.max(...rms);
  return syl.map(([s, r, e]) => {
    let v = []; for (let i = Math.max(0, Math.floor((r - .012) * 100)); i < Math.min(hz.length, Math.ceil((e - .015) * 100)); i++) if (hz[i] > 0 && rms[i] > pk * .04) v.push(st(hz[i]));
    if (v.length < 4) return null; const m = [...v].sort((a, b) => a - b)[v.length >> 1]; v = v.map(q => q - m > 9 ? q - 12 : q - m < -9 ? q + 12 : q);
    const k = Math.max(2, Math.floor(v.length / 3)); return { a: mean(v.slice(0, k)), m: mean(v.slice(k, -k).length ? v.slice(k, -k) : v), z: mean(v.slice(-k)), lo: Math.min(...v), hi: Math.max(...v), n: v.length };
  });
}
/** ref: 話者の平均の高さ。声調 t の形になっているか */
export function shapeOk(f, t, ref) {
  if (!f) return t === 5; const a = f.a - ref, m = f.m - ref, z = f.z - ref, av = (a + m + z) / 3;
  if (t === 1) return Math.abs(z - a) < 4.2 && av > -0.8;
  if (t === 2) return z - Math.min(a, m) > 1.2 && z > a - 0.5;
  if (t === 3) return av < 0.3 && Math.min(m, z) < -0.8;
  if (t === 4) return Math.max(a, m) - z > 2.4;
  return true;
}
if (process.argv[1]?.endsWith("qa.mjs") && process.argv[2]) {
  const D = process.argv[2], W = JSON.parse(fs.readFileSync(D + '/jobs.json.words')); const M = Object.assign({}, ...fs.readdirSync(D).filter(f => /^meta_/.test(f)).map(f => JSON.parse(fs.readFileSync(D + '/' + f))));
  const F = {}; for (const k in M) (F[k.slice(0, 6)] ??= {})[k.slice(7)] = features(`${D}/${k}.wav`, M[k].s);
  const bad = {}; const R = Object.entries(F).map(([v, o]) => { const l = Object.values(o).flat().filter(Boolean); const ref = mean(l.map(f => (f.a + f.m + f.z) / 3)); let ok = 0, n = 0; const ng = []; for (const id in o) W[id].t.forEach((t, i) => { n++; if (shapeOk(o[id][i], t, ref)) ok++; else { ng.push(W[id].h + (i + 1) + ':' + t); bad[t] = (bad[t] || 0) + 1; } }); return { v, ok, n, hz: Math.round(100 * 2 ** (ref / 12)), ng }; }).sort((a, b) => b.ok - a.ok);
  for (const r of R) console.log(r.v, `${r.ok}/${r.n}`, r.hz + 'Hz', r.ng.join(' ')); console.log('声調別の不合格', bad);
}
