// 今日の練習の組み立て。DOM に依存しない純粋な関数だけを置く。
import { retrievability } from './fsrs.js';
import { dayNo } from './store.js';

export const BUDGET = {
  5: { ear: 8, mouth: 2, due: 8, neu: 2 },
  10: { ear: 10, mouth: 3, due: 14, neu: 3 },
  20: { ear: 16, mouth: 5, due: 30, neu: 5 },
};

/** 場面の中の項目を、教える順に並べる。文を覚え終えたあとに、その文を使う型が来る */
export const order = u => [...u.lines.map((_, i) => `${u.id}.${i}`), `f:${u.id}`];

export function unitState(u, s) {
  const ids = order(u), known = ids.filter(i => s.cards[i]).length;
  return { known, total: ids.length, talk: s.talk[u.id] || 0, done: known === ids.length && (s.talk[u.id] || 0) >= 3 };
}

/** いま進めている場面。覚える項目が残っている最初の場面 */
export function currentUnit(units, s) {
  return units.find(u => order(u).some(i => !s.cards[i])) || null;
}

export function dueCards(units, s, today = dayNo()) {
  const all = new Set(units.flatMap(order));
  return Object.entries(s.cards).filter(([k, c]) => all.has(k) && c.due <= today)
    .map(([k, c]) => [k, retrievability(today - c.last, c.s)]).sort((a, b) => a[1] - b[1]).map(([k]) => k);
}

/** 今日やる会話。進行中の場面で段階が残っていればそれを、なければ前の場面の残りや復習を出す */
export function pickTalk(units, s, today = dayNo()) {
  const cur = currentUnit(units, s), seen = units.filter(u => u.lines.some((_, i) => s.cards[`${u.id}.${i}`]));
  const late = seen.find(u => (s.talk[u.id] || 0) < 3 && u !== cur); // 先に進んだのに会話が残っている
  if (late) return { id: late.id, level: (s.talk[late.id] || 0) + 1 };
  const rev = seen.filter(u => s.cards['t:' + u.id] && s.cards['t:' + u.id].due <= today)[0];
  if (rev) return { id: rev.id, level: 3, review: true };
  if (cur && (s.talk[cur.id] || 0) < 3) return { id: cur.id, level: (s.talk[cur.id] || 0) + 1 };
  return null;
}

export function build(units, s, min = s.set.min, today = dayNo()) {
  const b = BUDGET[min] || BUDGET[10], due = dueCards(units, s, today), first = !Object.keys(s.cards).length;
  // 復習がたまっている日は、新しい文を減らして追いつく
  let n = due.length > b.due * 1.5 ? 0 : due.length > b.due ? 1 : b.neu;
  const fresh = [];
  for (const u of units) { if (fresh.length >= n) break; for (const i of order(u)) if (!s.cards[i] && fresh.length < n) fresh.push(i); }
  const steps = [];
  if (!s.seen.tones) steps.push({ k: 'tones' });
  steps.push({ k: 'ear', n: b.ear }, { k: 'mouth', n: b.mouth });
  if (due.length) steps.push({ k: 'recall', ids: due.slice(0, b.due) });
  if (fresh.length) steps.push({ k: 'fresh', ids: fresh });
  // 新しい文を入れたあとの状態で会話を選ぶ（初日から会話まで行く）
  const after = { ...s, cards: { ...s.cards } }; for (const i of fresh) after.cards[i] = { due: today + 1 };
  const t = pickTalk(units, after, today); if (t) steps.push({ k: 'talk', ...t });
  return { steps, due: due.length, fresh: fresh.length, first };
}
