// 学習記録。端末の localStorage だけに保存し、外には送らない。
import { next, interval, DAY } from './fsrs.js';

const KEY = 'kaikou:v1';
const obj = x => x && typeof x === 'object' && !Array.isArray(x);
const num = (x, d, lo = -Infinity, hi = Infinity) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);

/** 1 日の区切りは午前 4 時。夜更かしの練習を翌日に数えない */
export const dayNo = (t = Date.now()) => Math.floor((t - new Date(t).getTimezoneOffset() * 60000 - 4 * 3600000) / DAY);

export const blank = () => ({
  v: 1,
  set: { min: 10, rate: 1, asr: null, pinyin: true },
  cards: {},   // id → {s, d, last(日), due(日), n, lapse, at(ms)}
  ear: {},     // 声調の組や音の対 → 直近 12 回の正誤 "1101…"
  mouth: {},   // 声調の組 → 発音の直近 8 回
  talk: {},    // 場面 → 終えた段階 0..3
  days: {},    // 日 → {sec, say, neu}
  meds: [],    // 自分の声の高さ（半音）の直近の中央値
  seen: {},    // 一度だけ出す説明
});

/** 壊れた値や知らない形を落として、必ず使える形にする */
export function clean(x) {
  const b = blank(); if (!obj(x)) return b;
  if (obj(x.set)) {
    b.set.min = [5, 10, 20].includes(x.set.min) ? x.set.min : 10;
    b.set.rate = [0.7, 0.85, 1].includes(x.set.rate) ? x.set.rate : 1;
    b.set.asr = typeof x.set.asr === 'boolean' ? x.set.asr : null;
    b.set.pinyin = x.set.pinyin !== false;
  }
  const today = dayNo();
  if (obj(x.cards)) for (const [k, c] of Object.entries(x.cards)) {
    if (!/^(u\d+\.\d+|f:u\d+|t:u\d+)$/.test(k) || !obj(c) || !(c.s > 0) || !(c.d >= 1)) continue;
    const last = num(c.last, today, 0, today);
    b.cards[k] = { s: num(c.s, 1, 0.001, 36500), d: num(c.d, 5, 1, 10), last, due: num(c.due, today, 0, last + 366), n: num(c.n, 1, 0), lapse: num(c.lapse, 0, 0), at: num(c.at, 0, 0) };
  }
  for (const f of ['ear', 'mouth']) if (obj(x[f])) for (const [k, v] of Object.entries(x[f])) if (typeof v === 'string' && /^[01]{1,20}$/.test(v) && /^[\w-]{1,8}$/.test(k)) b[f][k] = v.slice(-12);
  if (obj(x.talk)) for (const [k, v] of Object.entries(x.talk)) if (/^u\d+$/.test(k)) b.talk[k] = Math.round(num(v, 0, 0, 3));
  if (obj(x.days)) for (const [k, v] of Object.entries(x.days)) if (/^\d{1,6}$/.test(k) && obj(v)) b.days[k] = { sec: num(v.sec, 0, 0, 86400), say: num(v.say, 0, 0), neu: num(v.neu, 0, 0) };
  if (Array.isArray(x.meds)) b.meds = x.meds.filter(q => typeof q === 'number' && q > -15 && q < 40).slice(-30);
  if (obj(x.seen)) for (const k of Object.keys(x.seen)) if (/^\w{1,16}$/.test(k)) b.seen[k] = true;
  return b;
}

/** 2 つの記録を合わせる（別のタブ・読み込んだファイル）。新しい方のカードを残す */
export function merge(a, b) {
  const r = clean(a), o = clean(b);
  for (const [k, c] of Object.entries(o.cards)) if (!r.cards[k] || c.at > r.cards[k].at) r.cards[k] = c;
  for (const f of ['ear', 'mouth']) for (const [k, v] of Object.entries(o[f])) if (!r[f][k] || v.length > r[f][k].length) r[f][k] = v;
  for (const [k, v] of Object.entries(o.talk)) r.talk[k] = Math.max(v, r.talk[k] || 0);
  for (const [k, v] of Object.entries(o.days)) { const p = r.days[k]; r.days[k] = p ? { sec: Math.max(p.sec, v.sec), say: Math.max(p.say, v.say), neu: Math.max(p.neu, v.neu) } : v; }
  if (o.meds.length > r.meds.length) r.meds = o.meds;
  Object.assign(r.seen, o.seen); if (r.set.asr === null) r.set.asr = o.set.asr;
  return r;
}

export const store = {
  s: blank(), persistent: true, note: null, onchange: null,
  load() {
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch { this.persistent = false; }
    if (raw != null) {
      try { this.s = clean(JSON.parse(raw)); } catch { try { localStorage.setItem(KEY + ':broken', raw); } catch { /* 保存できなくても続ける */ } this.s = blank(); this.note = 'broken'; }
    }
    if (this.persistent) { try { localStorage.setItem(KEY + ':t', '1'); localStorage.removeItem(KEY + ':t'); } catch { this.persistent = false; } }
    addEventListener('storage', e => {
      if (e.key !== KEY) return;
      if (e.newValue === null) { this.s = blank(); this.onchange?.(); return; }
      try { const set = this.s.set; this.s = merge(this.s, JSON.parse(e.newValue)); this.s.set = set; } catch { /* 読めない更新は無視 */ }
    });
    return this;
  },
  save() { if (!this.persistent) return false; try { localStorage.setItem(KEY, JSON.stringify(this.s)); return true; } catch { this.persistent = false; return false; } },
  reset() { this.s = blank(); try { localStorage.removeItem(KEY); } catch { /* 何もしない */ } },
  replace(x) { this.s = clean(x); this.save(); },

  grade(id, g, now = Date.now()) {
    const t = dayNo(now), c = this.s.cards[id], m = next(c || null, c ? Math.max(0, t - c.last) : 0, g);
    this.s.cards[id] = { s: m.s, d: m.d, last: t, due: g === 1 ? t : t + interval(m.s), n: (c?.n || 0) + 1, lapse: (c?.lapse || 0) + (g === 1 && c && c.n > 1 ? 1 : 0), at: now };
    this.save(); return this.s.cards[id];
  },
  hit(kind, key, ok, keep = 12) { this.s[kind][key] = ((this.s[kind][key] || '') + (ok ? 1 : 0)).slice(-keep); this.save(); },
  rate(kind, key) { const v = this.s[kind][key]; return v ? [...v].filter(c => c === '1').length / v.length : null; },
  day(add = {}) { const k = dayNo(), d = (this.s.days[k] ||= { sec: 0, say: 0, neu: 0 }); for (const q in add) d[q] = Math.min(86400, d[q] + add[q]); this.save(); return d; },
  pushMed(m) { this.s.meds = [...this.s.meds, m].slice(-30); this.save(); },
  myRef() { const m = [...this.s.meds].sort((a, b) => a - b); return m.length >= 4 ? m[m.length >> 1] : null; },
  streak() { let d = dayNo(), n = 0; if (!this.s.days[d]) d--; while (this.s.days[d]) { n++; d--; } return n; },
};
