import assert from 'assert'; import { next, interval, retrievability } from '../site/js/fsrs.js';
// py-fsrs の tests/test_basic.py にある期待値
let m = null; [[1, 0], [3, 0], [3, 1], [3, 3], [3, 8], [3, 21]].forEach(([g, d]) => m = next(m, d, g));
assert(Math.abs(m.s - 53.62691) < 1e-4, 's ' + m.s); assert(Math.abs(m.d - 6.3574867) < 1e-4, 'd ' + m.d);
let k = null, iv = []; let el = 0; for (const g of [3, 3, 3, 3, 3, 3]) { k = next(k, el, g); el = iv.length ? interval(k.s) : 0; iv.push(el); }
assert.deepEqual(iv.slice(1), [2, 11, 46, 163, 365]);
for (let i = 0; i < 1e5; i++) { let c = null, days = 0; for (let j = 0; j < 8; j++) { const g = 1 + Math.floor(Math.random() * 4); c = next(c, days, g); days = [0, 0.5, 1, 3, 40, 900, 1e5][Math.floor(Math.random() * 7)]; assert(Number.isFinite(c.s) && c.s > 0 && c.d >= 1 && c.d <= 10); const n = interval(c.s); assert(n >= 1 && n <= 365); } }
assert(Math.abs(retrievability(5, 5) - 0.9) < 1e-9); console.log('fsrs OK', iv);
