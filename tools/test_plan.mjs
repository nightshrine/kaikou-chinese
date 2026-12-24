// 学習記録と「今日の練習」の組み立てを、長い期間の模擬と壊れた記録で試す
import assert from 'assert'; import fs from 'fs';
const mem = {}; globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => delete mem[k] }; globalThis.addEventListener = () => { };
const { store, clean, merge, dayNo, blank } = await import('../site/js/store.js'); const { build, order, currentUnit, dueCards } = await import('../site/js/plan.js'); const { DAY } = await import('../site/js/fsrs.js');
const U = JSON.parse(fs.readFileSync(new URL('../site/data/course.json', import.meta.url))).units; const all = U.flatMap(order); assert.equal(new Set(all).size, 132);
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
for (const [min, good] of [[5, .9], [10, .85], [20, .85], [10, .3]]) {
  store.s = blank(); store.s.set.min = min; let now = Date.parse('2026-12-24T09:00:00+09:00'), fin = null, maxDue = 0, talks = 0; const loads = [];
  for (let d = 0; d < 200; d++, now += DAY) {
    if (rnd() < .1) continue; const t = dayNo(now), p = build(U, store.s, min, t); assert(p.steps.length >= 2); maxDue = Math.max(maxDue, p.due); let n = 0;
    for (const s of p.steps) { if (s.ids) { assert.equal(new Set(s.ids).size, s.ids.length); for (const i of s.ids) { store.grade(i, rnd() < good ? 3 : 1, now); n++; } } if (s.k === 'tones') store.s.seen.tones = true; if (s.k === 'talk') { talks++; assert(s.level >= 1 && s.level <= 3); store.s.talk[s.id] = Math.max(store.s.talk[s.id] || 0, s.level); if (s.level === 3) store.grade('t:' + s.id, 3, now); } }
    loads.push(n); if (!currentUnit(U, store.s) && fin == null) fin = d;
  }
  console.log(`${min} 分・正答率 ${good}: 全項目の導入まで ${fin} 日, 復習の最大 ${maxDue} 件, 会話 ${talks} 回, 1 日平均 ${(loads.reduce((a, b) => a + b) / loads.length).toFixed(1)} 件`);
}
for (const bad of [null, 1, 'x', [], {}, { v: 1 }, { cards: 5 }, { cards: { 'u1.0': null, 'u1.1': { s: 'a' }, 'u1.2': { s: 1e99, d: 999, last: -5, due: 1e12 }, __proto__: { x: 1 }, '<img>': { s: 1, d: 1 } }, set: { min: 7, rate: 'x' }, days: { a: 1, 20000: { sec: NaN } }, meds: ['x', 1e9, NaN, 3], talk: { u1: 99 }, ear: { a: '01x', '1': '0101' }, seen: { tones: 1 } }]) { const c = clean(bad); store.s = c; const p = build(U, c); assert(p.steps.length); for (const k of Object.values(c.cards)) assert(k.d <= 10 && k.s <= 36500); assert([5, 10, 20].includes(c.set.min)); JSON.stringify(c); }
const a = blank(), b = blank(); a.cards['u1.0'] = { s: 1, d: 5, last: 1, due: 2, n: 1, lapse: 0, at: 5 }; b.cards['u1.0'] = { ...a.cards['u1.0'], s: 9, at: 9 }; b.cards['u1.1'] = { ...a.cards['u1.0'] }; const m = merge(a, b); assert.equal(m.cards['u1.0'].s, 9); assert(m.cards['u1.1']);
store.s = blank(); store.grade('u1.0', 1); assert.equal(store.s.cards['u1.0'].due, dayNo()); store.grade('u1.0', 3); assert(store.s.cards['u1.0'].due > dayNo()); store.grade('u1.0', 3, Date.now() - 40 * DAY); assert(Number.isFinite(store.s.cards['u1.0'].s), '時計が戻っても壊れない');
assert(dayNo(new Date(2026, 11, 25, 3, 59).getTime()) === dayNo(new Date(2026, 11, 24, 12).getTime())); assert(dayNo(new Date(2026, 11, 25, 4, 1).getTime()) === dayNo(new Date(2026, 11, 24, 12).getTime()) + 1); console.log('plan OK');
