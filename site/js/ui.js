// 画面の部品。DOM を作る小さな道具と、声調の図
export function h(tag, attrs, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t || 'div'); if (cls.length) e.className = cls.join(' ');
  if (t === 'button') e.type = 'button';
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'on') for (const q in v) e.addEventListener(q, v[q]);
    else if (k === 'html') e.innerHTML = v; // 自分で作った SVG だけに使う
    else if (k === 'style') e.style.cssText = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  put(e, kids);
  if (SEG && (cls.includes('ask') || cls.includes('big')) && !cls.includes('zh')) { e.classList.add('ph'); for (const n of e.childNodes) if (n.nodeType === 3) n.data = phrases(n.data).join('\u200b'); }
  return e;
}
/** Safari は文節で改行する指定（word-break: auto-phrase）に対応していない。見出しだけ、文節の切れ目に改行してよい印（ゼロ幅の空白）を入れて代わりにする */
const SEG = globalThis.CSS && !CSS.supports('word-break', 'auto-phrase') && Intl.Segmenter ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;
/** 文節の近似。ひらがなか記号で終わる語の次に、漢字・カタカナ・英数字の語が来たら切る。「お名前」の「お」や「知り合う」の「知り」の後ろでは切らない */
export function phrases(t, seg = SEG || new Intl.Segmenter('ja', { granularity: 'word' })) {
  const out = []; let p = ''; for (const { segment: w } of seg.segment(t)) { if (out.length && !/^[おご]$/.test(p) && !/(?!少)\p{sc=Han}[いきぎしちびみり]$/u.test(out.at(-1)) && /[\p{sc=Hiragana}、。・）」]$/u.test(out.at(-1)) && /^[\p{sc=Han}\p{sc=Katakana}A-Za-z0-9「（]/u.test(w)) out.push(w); else if (out.length) out[out.length - 1] += w; else out.push(w); p = w; }
  return out;
}
/** e が下の固定ボタンに隠れていたら、見える所まで画面を送る。長くて入りきらないときは先頭を優先する */
export function reveal(e) {
  const f = document.querySelector('.foot'); if (!e?.isConnected || !f) return;
  const r = e.getBoundingClientRect(), d = Math.min(r.bottom + 12 - f.getBoundingClientRect().top, r.top - 12);
  if (d > 1) scrollBy({ top: d, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}
/** 中に足す。null と false は飛ばす（素の append は「false」という文字にしてしまう） */
export function put(e, ...kids) { for (const c of kids.flat(4)) if (c != null && c !== false) e.append(c.nodeType ? c : String(c)); return e; }
/** 中身を入れ替える */
export function swap(e, ...kids) { e.replaceChildren(); return put(e, kids); }
export const zh = (t, tag = 'span') => h(tag + '.zh', { lang: 'zh-Hans' }, t);
/** 日本語の説明に混ざる中国語に、中国語の字形を当てる。簡体字だけを確実に分けられないので、` ` で囲まれた所を使う */
export const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>',
  mic: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>',
};
const Y = l => 45 - (l - 1) * 10; // 5 段階の高さ → y（viewBox 0..50）
/** 声調の線。next は次の音節の声調、prev は前の音節の声調 */
export function levels(t, prev, next) {
  if (t === 1) return [[0.12, 5], [0.88, 5]];
  if (t === 2) return [[0.12, 3], [0.4, 3.3], [0.88, 5]];
  if (t === 3) return next == null ? [[0.1, 2], [0.45, 1], [0.65, 1], [0.9, 2.2]] : [[0.12, 2], [0.5, 1.1], [0.88, 1]];
  if (t === 4) return next === 4 ? [[0.12, 5], [0.88, 2.6]] : [[0.12, 5], [0.88, 1]];
  const y = { 1: 2, 2: 3, 3: 4, 4: 1 }[prev] || 2; return [[0.36, y], [0.62, y - 0.3]];
}
const path = p => p.map(([x, y], i) => (i ? 'L' : 'M') + (x * 100).toFixed(1) + ' ' + Y(y).toFixed(1)).join('');
export const staff = w => [1, 2, 3, 4, 5].map(l => `<line class="stf" x1="0" x2="${w}" y1="${Y(l)}" y2="${Y(l)}"/>`).join('');
export const toneSvg = (t, prev, next) => `<svg viewBox="0 -1 100 52" preserveAspectRatio="none" aria-hidden="true">${staff(100)}<path class="tn c${t}" d="${path(levels(t, prev, next))}"/></svg>`;
/** 声調の並び（1〜2 音節）を 1 枚の図にする */
export const shapeSvg = ts => `<svg viewBox="0 -1 ${ts.length * 100} 52" preserveAspectRatio="none" aria-hidden="true">${staff(ts.length * 100)}${ts.map((t, i) => `<g transform="translate(${i * 100})"><path class="tn c${t}" d="${path(levels(t, ts[i - 1], ts[i + 1]))}"/></g>`).join('')}</svg>`;
export const NAME = { 1: '高く平ら', 2: '上がる', 3: '低い', 4: '下がる', 5: '軽く短い' };

/** 文を、旋律・漢字・拼音の 3 段で組む。marks は音節ごとの判定 */
export function sentence(s, { size = '', py = true, mel = true, marks = null, tap = true } = {}) {
  const box = h('div.sent' + (size ? '.' + size : '') + (py ? '' : '.nopy'), { lang: 'zh-Hans' }), gl = h('p.gloss', { 'aria-live': 'polite' });
  const all = s.w.flatMap((w, i) => w.t.map((t, k) => ({ t, end: k === w.t.length - 1 && !!w.p })));
  let n = 0;
  for (const w of s.w) {
    const p = w.py.split(' ');
    const kids = [...w.h].map((c, i) => {
      const q = n++, prev = q && !all[q - 1].end ? all[q - 1].t : null, next = all[q].end || q + 1 >= all.length ? null : all[q + 1].t, m = marks?.[q]?.k;
      return h('span.sy' + (m && m !== 'ok' ? '.' + m : ''), null, mel && h('span', { html: toneSvg(w.t[i], prev, next) }), h('span.h', null, c), py && h('span.p', { lang: 'zh-Latn' }, p[i]));
    });
    const e = tap ? h('button.w', { 'aria-expanded': 'false', on: { click: () => { const o = e.getAttribute('aria-expanded') === 'true'; box.querySelectorAll('.w').forEach(x => x.setAttribute('aria-expanded', 'false')); gl.replaceChildren(); if (!o) { e.setAttribute('aria-expanded', 'true'); gl.append(h('b.zh', { lang: 'zh-Hans' }, w.h), ' ', w.py, '　', w.g); } } } }, kids) : h('span.w', { style: 'cursor:inherit' }, kids);
    box.append(w.p ? h('span.wp', null, e, h('span.pu', { 'aria-hidden': 'true' }, w.p)) : e); // 句読点だけが次の行に落ちないよう、前の語とひとまとめにする
  }
  return tap ? h('div', null, box, gl) : box;
}
/** 単語 1 つ（発音練習用）を文と同じ形で扱う */
export const asSent = w => ({ w: [{ h: w.h, py: w.py, t: w.t, g: w.g }] });

/** 手本と自分の高さを重ねた図。v は半音の配列（null は無声）、中央を 0 にそろえて渡す */
export function chart(model, mine, label) {
  const W = 300, H = 100, all = [...model.v, ...(mine?.v || [])].filter(q => q != null);
  const hi = Math.max(6, ...all) + 1, lo = Math.min(-6, ...all) - 1, y = q => ((hi - q) / (hi - lo)) * H;
  const line = (v, cls, x0 = 0, x1 = W) => { let d = '', on = false; v.forEach((q, i) => { if (q == null) { on = false; return; } d += (on ? 'L' : 'M') + (x0 + (x1 - x0) * i / (v.length - 1)).toFixed(1) + ' ' + y(q).toFixed(1); on = true; }); return `<path class="tn ${cls}" d="${d}"/>`; };
  let g = ''; const n = model.t?.length || 1, b = model.b || [0, 1];
  for (let i = 0; i < n; i++) { const a = Math.round(b[i] * model.v.length), z = Math.min(model.v.length, Math.round(b[i + 1] * model.v.length) + 1); const v = model.v.map((q, k) => k >= a && k < z ? q : null); g += line(v, 'mdl c' + (model.t?.[i] || 5)); if (i) g += `<line class="stf" x1="${b[i] * W}" x2="${b[i] * W}" y1="0" y2="${H}" stroke-dasharray="3 4"/>`; }
  return h('figure.chart', { role: 'img', 'aria-label': label || '声の高さの図' }, h('div', { html: `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${g}${mine ? line(mine.v, 'me') : ''}</svg>` }));
}
let tm; export function toast(t) { document.querySelector('.toast')?.remove(); clearTimeout(tm); const e = h('div.toast', { role: 'status' }, t); document.body.append(e); tm = setTimeout(() => e.remove(), 4200); }
