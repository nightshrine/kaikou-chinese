// 学習記録の保存。壊れた記録・保存できないブラウザ・別タブ・読み込みを試す
import assert from 'assert'; const L = {}; globalThis.addEventListener = (n, f) => { L[n] = f; };
const mem = o => ({ o: { ...o }, getItem(k) { return this.o[k] ?? null; }, setItem(k, v) { this.o[k] = String(v); }, removeItem(k) { delete this.o[k]; } });
globalThis.localStorage = mem(); const { store, clean, merge, blank, dayNo } = await import('../site/js/store.js'); const K = 'kaikou:v1', boot = v => { globalThis.localStorage = mem(v == null ? {} : { [K]: v }); store.s = blank(); store.note = null; store.persistent = true; store.load(); return store.s; };
for (const v of [null, '', '{', 'null', '[]', '"x"', '123', '{}', '{"v":99}', '{"cards":[]}', '{"cards":{"u1.0":null,"__proto__":{"s":1},"constructor":{"s":1,"d":5},"u1.1":{"s":"x","d":5},"u1.2":{"s":-1,"d":5},"u1.3":{"s":1e999,"d":5}}}', '{"set":{"min":-5,"rate":"fast","asr":"yes"},"days":{"x":1,"5":{"sec":"a"}},"meds":[null,"3",99999],"ear":{"1":"abc","2":"1111111111111111111111"},"talk":{"u1":99,"zz":1}}']) {
  const s = boot(v); assert.equal(s.set.min, 10); assert([0.7, 0.85, 1].includes(s.set.rate)); assert.equal(s.set.asr, null); for (const c of Object.values(s.cards)) assert(Number.isFinite(c.s) && c.s > 0 && Number.isFinite(c.due)); store.grade('u1.0', 3); store.hit('ear', '1', true); store.day({ say: 1 }); store.pushMed(3); assert(JSON.parse(localStorage.getItem(K)).cards['u1.0'], String(v)); assert(!Object.hasOwn(s.cards, 'constructor')); assert((s.talk.u1 ?? 0) <= 3);
}
boot('{'); assert.equal(store.note, 'broken'); assert.equal(localStorage.getItem(K + ':broken'), '{', '壊れた記録は捨てずに残す');
// 未来の日付（時計が進んでいたとき）でも、復習が永遠に来なくならない
const t = dayNo(), f = clean({ v: 1, cards: { 'u1.0': { s: 5, d: 5, last: t + 900, due: t + 9000, n: 3 } } }).cards['u1.0']; assert(f.last <= t && f.due <= t + 366);
// 保存できないブラウザ
globalThis.localStorage = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } }; store.persistent = true; store.s = blank(); store.load(); assert.equal(store.persistent, false); store.grade('u1.0', 3); store.reset();
globalThis.localStorage = { ...mem(), setItem() { throw new DOMException('q', 'QuotaExceededError'); } }; store.persistent = true; store.load(); assert.equal(store.persistent, false); store.grade('u1.0', 3); assert(store.s.cards['u1.0']);
// 別のタブで進んだ分を取り込む。設定は自分のものを保つ
boot(null); store.grade('u1.0', 3, Date.now() - 1000); store.s.set.min = 5; const o = blank(); o.cards['u1.1'] = { s: 2, d: 5, last: t, due: t + 2, n: 1, lapse: 0, at: Date.now() }; L.storage({ key: K, newValue: JSON.stringify(o) }); assert(store.s.cards['u1.0'] && store.s.cards['u1.1']); assert.equal(store.s.set.min, 5); L.storage({ key: K, newValue: '{bad' }); assert(store.s.cards['u1.1']); L.storage({ key: 'other', newValue: null }); assert(store.s.cards['u1.1']); L.storage({ key: K, newValue: null }); assert.equal(Object.keys(store.s.cards).length, 0);
// 合わせると、新しい方が残る。何度合わせても同じ
const a = blank(), b = blank(); a.cards['u1.0'] = { s: 1, d: 5, last: t, due: t, n: 1, lapse: 0, at: 10 }; b.cards['u1.0'] = { s: 9, d: 5, last: t, due: t + 9, n: 4, lapse: 0, at: 20 }; b.days[t] = { sec: 60, say: 3, neu: 1 }; const m = merge(a, b); assert.equal(m.cards['u1.0'].s, 9); assert.deepEqual(merge(m, b), m); assert.deepEqual(merge(b, a).cards, m.cards);
// 続いた日数と、日の区切り
boot(null); store.s.days = { [t - 1]: { sec: 1, say: 1, neu: 0 }, [t - 2]: { sec: 1, say: 1, neu: 0 }, [t - 4]: { sec: 1, say: 1, neu: 0 } }; assert.equal(store.streak(), 2); store.day({ say: 1 }); assert.equal(store.streak(), 3); const d = new Date(2026, 11, 24, 3, 59).getTime(); assert.equal(dayNo(d + 120000), dayNo(d) + 1); assert.equal(dayNo(new Date(2026, 11, 24, 23, 59).getTime()), dayNo(new Date(2026, 11, 25, 3, 0).getTime()));
for (let i = 0; i < 60; i++) store.pushMed(i % 9); assert(store.s.meds.length <= 30); console.log('store OK');
