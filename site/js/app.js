import { store, dayNo, merge, clean } from './store.js';
import { build, order, unitState, currentUnit, dueCards } from './plan.js';
import { setTable, best } from './match.js';
import { h, put, swap, zh, ICON, sentence, asSent, shapeSvg, NAME, chart, toast } from './ui.js';
import * as V from './voice.js';
import { judge, setTemplates, advise } from './tone.js';
import { ABOUT } from './about.js';

const $ = document.getElementById('app'), hold = document.getElementById('hold');
let U = [], S = null, byId = {}, NEXT = {};
const st = () => store.s;
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const src = f => 'audio/' + f;
const fine = matchMedia('(hover:hover) and (pointer:fine)');
const asrOn = () => st().set.asr === true && V.asr.ok;
const say = (s, o = {}) => V.play(src(o.f || pick(s.a)), { rate: st().set.rate, ...o });
/** 待つ。その間に別の再生・録音が始まっていたら false（後から音をかぶせない） */
const still = async (ms, sig) => { const n = V.turnNo(); await V.wait(ms, sig); return V.turnNo() === n; };
const kbd = t => h('kbd', { 'aria-hidden': 'true' }, t);

/* ---------- 画面の切り替え ---------- */
let scr = null; // いまの画面の AbortController。切り替えると音・録音・待ちがまとめて止まる
let keys = {};
function screen(play) { document.querySelector('.toast')?.remove(); scr?.abort(); scr = new AbortController(); V.hush(); V.stopListening(); V.stopRecording(); keys = {}; $.className = play ? 'play' : ''; swap($); document.querySelector('nav.tabs').hidden = !!play; scrollTo(0, 0); return scr.signal; }
const grab = () => { if (fine.matches) hold.focus({ preventScroll: true }); };
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
  const t = e.target; if (t !== hold && t !== document.body && (t.closest?.('input,select,textarea,a') || ((e.key === ' ' || e.key === 'Enter') && t.closest?.('button')))) return;
  const k = e.key === 'Enter' ? ' ' : e.key.length === 1 ? e.key.toLowerCase() : e.key, f = keys[k];
  if (t === hold && k !== 'Tab') e.preventDefault(); if (!f) return;
  e.preventDefault(); if (!e.repeat) f();
});
const click = b => () => { if (b.isConnected && !b.disabled) b.click(); };

const TABS = [['today', '今日'], ['units', '場面'], ['sounds', '音'], ['set', '設定']];
const nav = h('nav.tabs', { 'aria-label': 'メニュー', hidden: true }, h('div', null, TABS.map(([k, t]) => h('button', { 'data-k': k, on: { click: () => go(k) } }, t))));
put(document.body, nav);
const VIEWS = { today, units, sounds, set: settings, about };
function go(k, ...a) {
  if (location.hash !== '#' + k) history.replaceState(null, '', '#' + k);
  nav.querySelectorAll('button').forEach(b => b.dataset.k === (k === 'about' ? 'set' : k) ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  VIEWS[k](...a);
}

/* ---------- 今日 ---------- */
const KIND = { tones: ['声調', '4 つの声調のしくみを知る'], ear: ['耳', n => `音の聞き分け ${n.n} 問`], mouth: ['口', n => `声の高さを見ながら発音 ${n.n} 語`], recall: ['思い出す', n => `前に覚えた文を声に出す ${n.ids.length} 件`], fresh: ['新しい文', n => `聞いて、まねて、言う ${n.ids.length} 件`], talk: ['会話', n => byId[n.id].title] };
const strong = () => { const t = dayNo(); return Object.entries(st().cards).filter(([k, c]) => /^u/.test(k) && c.due > t).length; };
function today() {
  screen(); const p = build(U, st()), cur = currentUnit(U, st()), d = st().days[dayNo()];
  const go1 = h('button.btn.go.wide.mic', { on: { click: () => start(p) } }, d?.say ? '続けて練習する' : '今日の練習を始める', kbd('Space')); keys[' '] = click(go1);
  put($, h('header.brand', null, h('b', { lang: 'zh-Hans' }, '开口'), h('span.sub', null, 'kāikǒu ＝ 口を開く、話し始める')),
    h('h1.big', null, cur ? `${cur.title}` : 'すべての場面を学び終えました'), h('p.sub', { style: 'margin-top:6px' }, cur ? cur.goal : '復習と会話で、言える状態を保ちます'),
    h('ol.today', null, p.steps.map(s => h('li', null, h('span', null, KIND[s.k][0]), h('span', null, typeof KIND[s.k][1] === 'string' ? KIND[s.k][1] : KIND[s.k][1](s))))),
    h('div.stack', null, h('div.seg', { role: 'group', 'aria-label': '練習の長さ' }, [5, 10, 20].map(m => h('button', { 'aria-pressed': String(st().set.min === m), on: { click: () => { st().set.min = m; store.save(); today(); } } }, `${m} 分`))), go1),
    h('div.nums', null, num(strong(), '言える文'), num(d?.say || 0, '今日、声に出した回数'), num(store.streak(), '続いた日数')));
  if (!store.persistent) put($, h('p.note', { style: 'margin-top:20px' }, 'このブラウザでは記録を保存できません。プライベートブラウズを切るか、別のブラウザで開くと記録が残ります。'));
  grab();
}
const num = (n, t) => h('div', null, h('b', null, n), h('span.sub', null, t));

/* ---------- 練習の進行 ---------- */
class Stop extends Error { }
let T0 = 0;
async function start(p, back = 'today') {
  V.unlock(); V.retryAsr();
  if (st().set.asr === null && p.steps.some(s => ['recall', 'fresh', 'talk'].includes(s.k))) { if (!(await consent(back))) return; }
  // 進み具合は、中の問題の数で数える
  const w = p.steps.map(s => s.k === 'tones' ? 2 : s.k === 'talk' ? byId[s.id].talk.turns.length / 2 : s.ids ? s.ids.length * (s.k === 'fresh' ? 2 : 1) : s.n), tot = w.reduce((a, b) => a + b, 0);
  const run = { base: 0, tot, res: { ear: [0, 0], neu: 0, say: 0, talk: null }, back }; T0 = Date.now();
  try {
    for (const [i, s] of p.steps.entries()) { run.w = w[i]; await STEPS[s.k](s, run); run.base += w[i]; }
    clock(); finish(run);
  } catch (e) { if (!(e instanceof Stop) && !V.isAbort(e)) { console.error(e); clock(); go('today'); toast('練習を続けられませんでした。ここまでの記録は残っています。'); } }
}
function clock() { if (T0) { store.day({ sec: Math.min(3600, Math.round((Date.now() - T0) / 1000)) }); T0 = 0; } }

/** 1 問ぶんの画面。done(値) で次へ進み、× で練習を抜ける */
function step(run, at, draw) {
  return new Promise((ok, ng) => {
    const sig = screen(true); let over = false;
    const done = v => { if (over) return; over = true; ok(v); };
    const quit = () => { if (over) return; over = true; clock(); ng(new Stop()); go(run.back); };
    sig.addEventListener('abort', () => { if (!over) { over = true; clock(); ng(new Stop()); } });
    const body = h('div.body'), foot = h('div.foot');
    put($, h('div.bar', null, h('button.x', { 'aria-label': '練習をやめる', on: { click: quit } }, '×'), h('div.prog', { role: 'progressbar', 'aria-valuenow': Math.round(100 * (run.base + at) / run.tot), 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': '進み具合' }, h('i', { style: `width:${Math.min(100, 100 * (run.base + at) / run.tot)}%` }))), h('div.stage', null, body, foot));
    keys.Escape = quit;
    Promise.resolve(draw({ body, foot, sig, done })).catch(e => { if (over || V.isAbort(e)) return; over = true; ng(e); });
    grab();
  });
}
const main = (t, f, cls = '') => { const b = h('button.btn.go.wide' + cls, { on: { click: f } }, t, kbd('Space')); keys[' '] = click(b); return b; };
const hearBtn = (f, t = '聞く') => { const b = h('button.btn.wide', { on: { click: f } }, h('span', { html: ICON.play, style: 'width:18px;height:18px;fill:currentColor;display:inline-flex' }), t, kbd('↓')); keys.ArrowDown = click(b); return b; };
const blocked = r => { if (r === 'failed') toast(navigator.onLine === false ? '通信が切れているため、音を鳴らせません。' : '音を読み込めませんでした。もう一度押してください。'); return r; };

function consent(back) {
  return new Promise(ok => {
    const sig = screen(true); sig.addEventListener('abort', () => ok(false));
    const choose = v => { V.unlock(); st().set.asr = v; store.save(); ok(true); };
    const sup = V.asr.ok, a = h('button.btn.go.wide', { on: { click: () => choose(true) } }, '音声認識を使う'), b = h('button.btn.wide', { on: { click: () => choose(false) } }, sup ? '使わずに、自分で判断する' : '始める');
    put($, h('div.bar', null, h('button.x', { 'aria-label': 'もどる', on: { click: () => { ok(false); go(back); } } }, '×')), h('div.stage', null, h('div.body', null, h('h1.ask', null, sup ? 'あなたの中国語が通じるか、ブラウザの音声認識で確かめますか' : 'このブラウザでは音声認識を使えません'),
      sup ? h('p', null, '使うと、話した声がブラウザの提供元（Chrome なら Google、Safari なら Apple）に送られ、文字になって返ってきます。このアプリが声を保存したり、ほかへ送ったりすることはありません。') : h('p', null, '声に出して言ったあと、手本を聞いて自分で判断する形で進めます。Chrome か Safari で開くと、通じたかどうかを判定できます。'),
      h('p.sub', null, '声調の練習で録音した声は、端末の中だけで調べます。設定でいつでも変えられます。')), h('div.foot', null, sup ? [a, b] : b)));
    if (!sup) b.classList.add('go');
  });
}

const STEPS = { tones: tonesStep, ear: earStep, mouth: mouthStep, recall: (s, r) => recallStep(s.ids, r), fresh: freshStep, talk: talkStep };

/* ---------- 声調のしくみ ---------- */
const HOW = { 1: '高い声を、まっすぐ保つ。', 2: '「えっ？」と聞き返すときのように、下から上へ引き上げる。', 3: '低く抑える。がっかりして「あーあ」と言うときの低さ。無理に上げなくてよい。', 4: '高い所から一気に落とす。カラスの「カー」の下がり方。' };
async function tonesStep(s, run) {
  await step(run, 0, ({ body, foot, sig, done }) => {
    const set = S.mono[0];
    put(body, h('h1.ask', null, '中国語は、声の高さの動きが違うと別の言葉になります'), h('p', null, '「マー」と言うだけでも、4 通りの意味があります。図は、下の線が自分の低い声、上の線が高い声です。順に押して、線の動きと声を結びつけてください。'),
      h('div.opts', null, set.map((w, i) => h('button.opt', { on: { click: async () => blocked(await say(w, { sig })) } }, h('span', { html: shapeSvg([i + 1]), style: 'width:100%;display:flex;justify-content:center' }), h('span.h', { lang: 'zh-Hans' }, w.h), h('span', null, w.py, '　', w.g)))),
      h('ul.tips', null, [1, 2, 3, 4].map(t => h('li', null, h('b', null, `第 ${t} 声（${NAME[t]}）`), h('br'), HOW[t]))));
    put(foot, main('聞き分けに進む', () => done()));
  });
  st().seen.tones = true; store.save();
}

/* ---------- 耳 ---------- */
const rateOf = ks => { const v = ks.map(k => st().ear[k] || '').join(''); return v.length ? [...v].filter(c => c === '1').length / v.length : 0; };
const monoReady = () => { const v = ['1', '2', '3', '4'].map(k => st().ear[k] || ''); return v.join('').length >= 16 && rateOf(['1', '2', '3', '4']) >= 0.75; };
const pairKey = w => w.t.join('-');
/** 苦手なもの・まだ試していないものほど出やすくする */
function weak(list, key, kind = 'ear') { const ws = list.map(x => { const r = store.rate(kind, key(x)); return r == null ? 1.2 : 0.15 + (1 - r) * 2; }); let z = Math.random() * ws.reduce((a, b) => a + b, 0); for (let i = 0; i < list.length; i++) if ((z -= ws[i]) <= 0) return list[i]; return list.at(-1); }
function earQuestion(i, only) {
  if (only?.contrast || (!only && monoReady() && i % 3 === 2)) {
    const c = only?.contrast || weak(S.contrast, x => x.id), p = pick(c.pairs), k = Math.floor(Math.random() * 2);
    return { key: c.id, w: p[k], opts: shuffle(p).map(w => ({ w, ok: w === p[k] })), c, ask: 'どちらに聞こえましたか' };
  }
  if (!only?.pair && !monoReady()) { const g = pick(S.mono), t = +weak(['1', '2', '3', '4'], x => x); return { key: String(t), w: g[t - 1], opts: g.map((w, j) => ({ w, t: [j + 1], ok: j + 1 === t })), ask: '声の高さは、どう動きましたか' }; }
  // 3 声 + 3 声は 2 声 + 3 声と同じ音になるので、聞き分けには出さない
  const ps = S.pair.filter(g => !(g[0].c[0] === 3 && g[0].c[1] === 3)), g = only?.pair || weak(ps, x => pairKey(x[0])), w = pick(g), all = ps.map(x => x[0].t);
  const d = t => (t[0] !== w.t[0]) + (t[1] !== w.t[1]), one = shuffle(all.filter(t => d(t) === 1)), two = shuffle(all.filter(t => d(t) === 2));
  const mix = t => t.includes(2) || t.includes(3); one.sort((a, b) => mix(b) - mix(a)); // 2 声と 3 声の取り違えを優先して混ぜる
  return { key: pairKey(w), w, opts: shuffle([w.t, one[0], pick(one.slice(1)), two[0]]).map(t => ({ t, ok: t === w.t })), ask: '声の高さは、どう動きましたか' };
}
async function earStep(s, run) {
  let voice = null;
  for (let i = 0; i < s.n; i++) {
    const q = earQuestion(i, s.only), sure = (store.rate('ear', q.key) ?? 0) >= 0.8;
    // 慣れるまでは同じ人の声を続け、できてきたら毎回違う人の声にする
    const spk = f => f.split('/')[0]; if (sure || i % 5 === 0 || !q.w.a.some(f => spk(f) === voice)) voice = spk(pick(q.w.a));
    const f = q.w.a.find(x => spk(x) === voice); V.preload(src(f));
    await step(run, i, async ({ body, foot, sig, done }) => {
      const hear = h('button.hear', { 'aria-label': 'もう一度聞く', html: ICON.play, on: { click: () => sound() } }); keys.ArrowDown = click(hear);
      let heard = false, ans = false;
      const sound = async () => {
        hear.classList.add('on'); const r = await say(q.w, { f, sig, onstart: () => { if (!heard) swap(foot); heard = true; } }); hear.classList.remove('on');
        if (r === 'failed' && !foot.childElementCount) put(foot, h('button.btn.wide', { on: { click: () => done(null) } }, '音が鳴らないので、この問題をとばす'));
        return blocked(r);
      };
      const v = h('div', { 'aria-live': 'assertive' });
      const bs = q.opts.map((o, j) => { const b = h('button.opt', { 'aria-label': o.t ? `${o.t.map(t => NAME[t]).join('、')}` : null, on: { click: () => choose(o, b) } }, kbd(j + 1), o.t ? [h('span', { html: shapeSvg(o.t), style: 'width:100%;display:flex;justify-content:center' }), h('span.sub', null, o.t.map(t => t === 5 ? '軽声' : `${t} 声`).join(' ＋ '))] : [h('span.h', { lang: 'zh-Hans' }, o.w.h), h('span', null, o.w.py), h('span.sub', null, o.w.g)]); keys[String(j + 1)] = click(b); return b; });
      const choose = async (o, b) => {
        if (ans) return; if (!heard) { toast('先に音を聞いてください。'); return void sound(); }
        ans = true; bs.forEach((x, j) => { x.disabled = true; if (q.opts[j].ok) x.dataset.r = 'ok'; }); if (!o.ok) b.dataset.r = 'ng';
        store.hit('ear', q.key, o.ok); run.res.ear[0] += o.ok; run.res.ear[1]++;
        put(v, h('p.verdict', null, o.ok ? '正解' : '違います'), sentence(asSent(q.w), { tap: false }), h('p.sub', null, q.w.g));
        if (o.ok) { const n = main('次へ', () => done(true)); put(foot, n); grab(); await V.wait(1100, sig); return done(true); }
        if (q.c) put(v, h('p', { style: 'margin-top:8px' }, q.c.how));
        put(foot, o.w ? hearBtn(async () => { if (blocked(await say(o.w, { sig, f: o.w.a.find(x => spk(x) === voice) })) === 'ended' && await still(250, sig)) await sound(); }, '選んだ音 → 正解の音') : hearBtn(sound, 'もう一度聞く'), main('次へ', () => done(false))); grab(); foot.scrollIntoView({ block: 'end' });
        await sound();
      };
      put(body, h('p.ask', null, q.ask), hear, h('div.opts', null, bs), v);
      if (await still(250, sig) && await sound() === 'blocked') toast('丸いボタンを押すと音が鳴ります。');
    });
  }
}

/* ---------- 口（声の高さを図で見る） ---------- */
const MIC = { denied: 'マイクが許可されていません。ブラウザのアドレス欄か、端末の設定でマイクを許可してください。', nomic: 'マイクが見つかりません。', busy: 'ほかのアプリがマイクを使っています。', unsupported: 'このブラウザでは録音できません。', failed: '録音を始められませんでした。もう一度試してください。', dead: 'マイクから音が届きません。もう一度試してください。', lost: 'マイクが外れました。つなぎ直して、もう一度試してください。', silent: '声が小さくて聞き取れませんでした。マイクに近づいて、もう一度言ってください。', short: '短すぎて調べられませんでした。はっきり伸ばして言ってください。', unvoiced: '声の高さを読み取れませんでした。ささやき声ではなく、はっきり声を出してください。', long: '長すぎるようです。単語だけを、1 回言ってください。' };
/** 録音ボタン。押すと録り、話し終わると止まる。結果を cb に渡す */
function recBtn(sig, cb, { max = 4, label = '録音する' } = {}) {
  let busy = false; const lv = h('i'), b = h('button.btn.go.wide.mic', { on: { click: async () => {
    if (busy) return V.stopRecording(); busy = true; swap(b, 'マイクを準備しています'); b.classList.add('on');
    const r = await V.record({ max, sig, onlevel: v => { lv.style.transform = `scaleX(${v})`; }, onready: () => swap(b, '話してください', h('span.lv', null, lv)) });
    busy = false; b.classList.remove('on'); swap(b, h('span', { html: ICON.mic, style: 'display:inline-flex' }), 'もう一度録音する', kbd('Space')); if (r.err === 'abort' || sig.aborted) return; cb(r);
  } } }, h('span', { html: ICON.mic, style: 'display:inline-flex' }), label, kbd('Space')); keys[' '] = click(b); return b;
}
const minus = (v, m) => v.map(q => q == null ? null : q - m);
async function mouthStep(s, run) {
  const usePairs = s.only || monoReady() || Object.keys(st().mouth).length >= 3;
  for (let i = 0; i < s.n; i++) {
    const g = s.only?.pair || (usePairs ? weak(S.pair, x => pairKey(x[0]), 'mouth') : null), w = g ? pick(g) : pick(S.mono)[(i * 3) % 4];
    await step(run, i, async ({ body, foot, sig, done }) => {
      const pic = h('div'), msg = h('div', { 'aria-live': 'polite' }), model = { ...w.m, t: w.t }; let mine = null, url = null, tries = 0, best = false;
      sig.addEventListener('abort', () => url && URL.revokeObjectURL(url));
      const draw = m => swap(pic, chart(model, m, `手本は${w.t.map(t => NAME[t]).join('、')}`), h('p.key', { style: 'margin-top:8px' }, h('span', null, h('i.m'), '手本'), m && h('span', null, h('i'), 'あなた')));
      draw(); const third = w.c.length === 2 && w.c[0] === 3 && w.c[1] === 3;
      put(body, h('p.kick', null, '手本の線をなぞるつもりで言ってください'), Object.assign(sentence(asSent(w), { size: 'lg', tap: false })), h('p', { style: 'text-align:center;margin-top:4px' }, w.g), third && h('p.sub', null, '3 声が続くと、前の 3 声は 2 声の動きに変わります。'), pic, msg);
      const model1 = () => say(w, { f: w.a[0], sig }).then(blocked), next = h('button.btn', { style: 'flex:1', on: { click: () => finish1() } }, 'とばす', kbd('→')); keys.ArrowRight = click(next);
      const finish1 = () => { if (tries) store.hit('mouth', pairKey(w), best, 8); done(best); };
      const again = h('button.btn', { style: 'flex:1', hidden: true, on: { click: async () => { if (await V.play(url, { sig }) === 'ended' && await still(200, sig)) model1(); } } }, '聞き比べ');
      const rb = recBtn(sig, x => {
        if (x.err) { if (x.err !== 'stopped') swap(msg, h('p.note', null, MIC[x.err] || MIC.failed)); if (['denied', 'nomic', 'unsupported'].includes(x.err)) swap(next, '次へ'); return; }
        const c = V.analyse(x); if (!c.ok) return swap(msg, h('p.note', null, MIC[c.why]));
        if (url) URL.revokeObjectURL(url); url = V.toWav(x.x, x.sr); again.hidden = false; if (c.v.length > 220) return swap(msg, h('p.note', null, MIC.long));
        tries++; run.res.say++; store.day({ say: 1 }); store.pushMed(c.med); const j = judge(c, w.t, store.myRef());
        mine = { v: minus(c.v, c.med + (j.shift || 0)) }; draw(mine); best ||= j.ok;
        swap(msg, h('p.verdict', null, j.ok ? '声調の動きが手本に合っています' : `「${j.heard.map(t => t === 5 ? '軽声' : t + ' 声').join(' ＋ ')}」に近い動きです`), !j.ok && h('p', null, advise(j, w.t)));
        swap(next, '次へ', kbd('→')); if (j.ok || tries >= 3) { next.classList.add('go'); } msg.scrollIntoView({ block: 'nearest' });
      });
      put(foot, rb, h('div.row', null, (() => { const b = hearBtn(model1, '手本'); b.classList.remove('wide'); b.style.flex = '1'; return b; })(), again, next));
      if (await still(250, sig) && await model1() === 'blocked') toast('「手本」を押すと音が鳴ります。');
    });
  }
}

/* ---------- 文を声に出す（思い出す・会話で共通） ---------- */
const sylsOf = s => s.w.flatMap(w => [...w.h].map((c, i) => ({ h: c, b: w.b[i], c: w.c[i], t: w.t[i], py: w.py.split(' ')[i] })));
const marksOf = r => r && r.score >= 0.3 ? r.syl : null;
const HOWTO = {}; // 取り違えの組 → 発音の説明
function tipsFor(t, r) {
  if (r.score < 0.3) return []; // ほとんど違うときは、細かい指摘より手本を聞くほうが早い
  const out = [], sy = sylsOf(t), done = new Set();
  if (r.flip) out.push(h('li', null, '「〜ない」にあたる語が増えたか、抜けています。意味が逆に伝わります。'));
  r.syl.forEach((q, i) => {
    if (out.length >= 3) return; const a = sy[i], tag = [zh(a.h), ' ', a.py];
    if (q.k === 'near') { const p = NEXT.near(a.b, q.r[0]), k = p.join('/'); if (!done.has(k)) { done.add(k); out.push(h('li', null, tag, `が「${q.r[0].replace('v', 'ü')}」に聞こえています。`, HOWTO[k] || '')); } }
    else if (q.k === 'tone' && !done.has('t' + a.t)) { done.add('t' + a.t); out.push(h('li', null, tag, `の声調が違って聞こえた可能性があります。${HOW[a.t] || ''}`)); }
  });
  const miss = r.syl.map((q, i) => q.k === 'miss' ? sy[i].h : '').join(''); if (miss && out.length < 3) out.push(h('li', null, '聞き取れなかった所：', zh(miss)));
  return out;
}
const ERR = { nospeech: '声が届きませんでした。もう一度どうぞ。', network: '音声認識につながりませんでした。', denied: '音声認識かマイクが許可されていません。', unsupported: 'このブラウザでは中国語の音声認識を使えません。', nomic: 'マイクが見つかりません。', dead: '音声認識が始まりませんでした。', failed: '音声認識を始められませんでした。もう一度どうぞ。' };

/**
 * 言う → 判定。targets のどれかに合えば通じたことにする。
 * cb({ r: 比べた結果 | null, first: 話し始めまでの ms, gave: 答えを見たか })
 */
function speak(ctx, targets, cb, { shown = Date.now(), giveup = '答えを見る', selfLabel = '声に出して言ったら、答えを見る' } = {}) {
  const { foot, sig } = ctx, info = h('div', { 'aria-live': 'polite' }), box = h('div', { style: 'display:grid;gap:10px' }); let over = false, on = false, miss = 0;
  const end = v => { if (over) return; over = true; V.stopListening(); box.remove(); info.remove(); cb(v); };
  const self = () => { swap(box, main(selfLabel, () => end({ r: null, first: null }), '.mic')); };
  const ui = () => {
    if (!asrOn()) return self();
    const part = h('p.part', { lang: 'zh-Hans' }), b = h('button.btn.go.wide.mic', { on: { click: async () => {
      if (on) return V.finishListening(); on = true; const first0 = Date.now() - shown; b.classList.add('on'); swap(b, '聞く準備をしています'); swap(info, part); part.textContent = '';
      const x = await V.listen({ sig, onpart: t => { part.textContent = t; }, onready: () => swap(b, '話してください（押すと終わり）') });
      on = false; if (x.err === 'abort' || sig.aborted || over) return; b.classList.remove('on'); swap(b, h('span', { html: ICON.mic, style: 'display:inline-flex' }), 'もう一度話す', kbd('Space'));
      if (x.err) { if (x.err !== 'stopped') swap(info, h('p.note', null, ERR[x.err] || ERR.failed, V.asr.ok ? '' : ' 自分で判断する形に切り替えます。')); if (!V.asr.ok) self(); else if (x.err !== 'stopped' && ++miss === 2) put(box, h('button.link', { on: { click: () => { swap(info); self(); } } }, '声に出して、自分で判断する')); return; }
      store.day({ say: 1 }); end({ r: best(targets.map(sylsOf), x.alts), first: first0 + x.first });
    } } }, h('span', { html: ICON.mic, style: 'display:inline-flex' }), '話す', kbd('Space')); keys[' '] = click(b);
    const g = h('button.btn.wide', { on: { click: () => end({ r: null, first: null, gave: true }) } }, giveup, kbd('→')); keys.ArrowRight = click(g); swap(box, b, g);
  };
  ui(); swap(foot, info, box); grab();
  return { stop: () => end({ r: null, first: null, gave: true, late: true }), get on() { return on; } };
}

/* ---------- 思い出す ---------- */
function item(id) {
  if (id.startsWith('f:')) { const u = byId[id.slice(2)], f = u.frame; const last = item.last?.[id], c = f.fills.filter(x => x !== last); const s = pick(c.length ? c : f.fills); (item.last ||= {})[id] = s; return { ...s, note: '', frame: f }; }
  const [u, i] = id.split('.'); return byId[u].lines[+i];
}
const DAYS = n => n <= 0 ? 'このあと' : n < 30 ? `${n} 日後` : n < 365 ? `${Math.round(n / 30)} か月後` : '1 年後';
/** 1 枚ぶん。評価 1〜4 を返す。graded でなければ記録しない */
function recallOne(id, run, at, graded = true, label = '思い出す') {
  const s = item(id); V.preload(src(s.a[0]));
  return step(run, at, ctx => {
    const { body, foot, sig, done } = ctx, shown = Date.now(), py = st().set.pinyin;
    const hint = h('div', { style: 'min-height:44px' }), hb = h('button.link', { on: { click: () => { swap(hint, h('p', null, 'はじめの語：', zh(s.w[0].h), ' ', s.w[0].py, `　全部で ${s.w.reduce((n, w) => n + w.t.length, 0)} 音節`)); hinted = true; } } }, 'ヒントを見る'); let hinted = false; put(hint, hb);
    const ans = h('div');
    put(body, h('p.kick', null, label), h('p.ask', null, s.jp), hint, ans);
    speak(ctx, [s], async ({ r, first, gave }) => {
      hint.remove(); run.res.say += !gave; if (!r && !gave) store.day({ say: 1 });
      const voice = pick(s.a), hear = () => say(s, { f: voice, sig }).then(blocked);
      if (r) put(ans, h('p.verdict', null, r.pass ? '通じました' : r.score > 0.5 ? '惜しい' : 'まだ通じていません'), !r.pass && h('p.sub', { style: 'margin-bottom:8px' }, '聞こえた言葉：', zh(r.heard || '（なし）')));
      put(ans, sentence(s, { py, marks: marksOf(r) })); const tips = r ? tipsFor(s, r) : []; if (tips.length) put(ans, h('ul.tips', null, tips)); if (s.note) put(ans, h('p.sub', null, noted(s.note)));
      const sug = gave ? 1 : r ? (r.pass ? (r.score >= 0.95 && first < 3500 && !hinted ? 4 : 3) : r.score > 0.6 ? 2 : 1) : 3, c = st().cards[id];
      const G = [[1, '出なかった'], [2, 'つっかえた'], [3, '言えた'], [4, 'すぐ言えた']], t = dayNo();
      const bs = G.map(([g, t1]) => { const n = g === 1 ? 0 : NEXT.preview(c, g, t); return h('button' + (g === sug ? '.sug' : ''), { on: { click: () => { if (graded) store.grade(id, g); done(g); } } }, t1, h('small', null, graded ? DAYS(n) : '練習')); });
      bs.forEach((b, i) => { keys[String(i + 1)] = click(b); }); keys[' '] = click(bs[sug - 1]);
      swap(foot, h('p.sub', null, r ? '違うと思ったら、別の評価を選んでください' : '手本と比べて、どうでしたか'), h('div.grades', null, bs), hearBtn(hear, '手本を聞く')); grab(); foot.scrollIntoView({ block: 'end' });
      await hear();
    }, { shown });
  });
}
async function recallStep(ids, run, label) {
  const q = ids.map(id => [id, true]); let n = 0, extra = 0;
  while (q.length) { const [id, first] = q.shift(); const g = await recallOne(id, run, Math.min(n, ids.length), true, label || '日本語を見て、中国語で言ってください'); if (first) n++; if (g === 1 && extra < ids.length + 4) { extra++; q.splice(Math.min(3, q.length), 0, [id, false]); } }
}

/* ---------- 新しい文 ---------- */
/** 説明文の中で ⟦⟧ に囲まれた中国語に、中国語の字形を当てる */
const noted = t => t.split(/⟦(.+?)⟧/).map((x, i) => i % 2 ? zh(x) : x);
function introLine(id, run, at) {
  const isF = id.startsWith('f:'), u = byId[isF ? id.slice(2) : id.split('.')[0]];
  if (isF) return step(run, at, async ({ body, foot, sig, done }) => {
    const f = u.frame; put(body, h('p.kick', null, '型を覚えて、入れ替えて使う'), zh(f.pat, 'p.ask'), h('p', null, f.jp), h('p.sub', null, noted(f.note)), h('ul.lines', null, f.fills.map(s => h('li', null, h('div.top', null, h('div', null, sentence(s, { size: 'sm', py: st().set.pinyin }), h('p.sub', null, s.jp)), play1(s, sig))))));
    put(foot, main('自分で組み立ててみる', () => done())); if (!await still(300, sig)) return; for (const s of f.fills.slice(0, 2)) if (await say(s, { sig }) !== 'ended' || !await still(500, sig)) break;
  });
  const s = u.lines[+id.split('.')[1]]; V.preload(src(s.a[0]));
  return step(run, at, async ({ body, foot, sig, done }) => {
    const msg = h('div', { 'aria-live': 'polite' }); let url = null, n = 0; sig.addEventListener('abort', () => url && URL.revokeObjectURL(url));
    put(body, h('p.kick', null, `新しい文（${u.title}）`), h('p.ask', null, s.jp), sentence(s), s.note && h('p.sub', null, noted(s.note)), h('p.sub', null, '語を押すと意味が出ます。'), msg);
    const hear = () => say(s, { f: s.a[n++ % s.a.length], sig }).then(blocked);
    const mine = h('button.btn', { style: 'flex:1', hidden: true, on: { click: async () => { if (await V.play(url, { sig }) === 'ended' && await still(200, sig)) hear(); } } }, '聞き比べ');
    const nx = h('button.btn', { style: 'flex:1', on: { click: () => done() } }, '次へ', kbd('→')); keys.ArrowRight = click(nx);
    const hb = hearBtn(hear, '手本'); hb.classList.remove('wide'); hb.style.flex = '1';
    put(foot, recBtn(sig, x => {
      if (x.err) { if (x.err !== 'stopped') swap(msg, h('p.note', null, MIC[x.err] || MIC.failed, ' 録音しなくても、声に出してまねれば進めます。')); return; }
      const c = V.analyse(x); if (!c.ok) return swap(msg, h('p.note', null, MIC[c.why]));
      if (url) URL.revokeObjectURL(url); url = V.toWav(x.x, x.sr); mine.hidden = false; run.res.say++; store.day({ say: 1 }); store.pushMed(c.med);
      swap(msg, chart({ ...s.m, t: s.w.flatMap(w => w.t) }, { v: minus(c.v, c.med) }, '手本とあなたの声の高さ'), h('p.key', { style: 'margin-top:8px' }, h('span', null, h('i.m'), '手本'), h('span', null, h('i'), 'あなた')), h('p.sub', null, '上がる所と下がる所が手本と同じ向きなら、伝わる声調になっています。')); nx.classList.add('go'); msg.scrollIntoView({ block: 'nearest' });
    }, { max: 9, label: 'まねて録音する' }), h('div.row', null, hb, mine, nx));
    if (!await still(300, sig)) return; const r = await hear(); if (r === 'blocked') return toast('「手本」を押すと音が鳴ります。'); if (r === 'ended') { if (await still(700, sig)) await hear(); }
  });
}
async function freshStep(s, run) {
  const I = s.ids, at = i => Math.min(i, I.length * 2); let k = 0; const redo = [];
  const ask = async (id, graded) => { const g = await recallOne(id, run, at(k), graded, graded ? '覚えたばかりの文を、見ないで言ってください' : 'もう一度、見ないで言ってください'); if (graded) { k++; run.res.neu++; store.day({ neu: 1 }); } if (g === 1) redo.push(id); };
  for (let i = 0; i < I.length; i++) { await introLine(I[i], run, at(k)); k++; if (i) await ask(I[i - 1], true); }
  await ask(I.at(-1), true); if (I.length > 1) await ask(I[0], false);
  for (const id of [...new Set(redo)].slice(0, 4)) await recallOne(id, run, at(k), true, 'もう一度、見ないで言ってください');
}

/* ---------- 会話 ---------- */
const LV = { 1: ['手本を見ながら話す', '言い方が見えています。声に出して読み、流れをつかみます。'], 2: ['見ないで話す', '伝える内容だけが出ます。思い出せないときは、答えを見てかまいません。'], 3: ['間をあけずに話す', '6 秒以内に話し始めてください。考え込まずに口を動かす練習です。'] };
async function talkStep(s, run) {
  const u = byId[s.id], lv = Math.min(3, Math.max(1, s.level)), T = u.talk.turns, mineN = T.filter(t => t.who === 'B').length;
  await step(run, 0, ({ body, foot, done }) => { put(body, h('p.kick', null, `会話 ${lv} / 3`), h('h1.ask', null, u.talk.scene), h('p', null, h('b', null, LV[lv][0])), h('p', null, LV[lv][1])); put(foot, main('会話を始める', () => done())); });
  T.forEach(t => V.preload(src(t.a[0]))); let ok = 0;
  await step(run, 0.5, async ctx => {
    const { body, foot, sig, done } = ctx, log = h('div.log'); put(body, log); const down = () => foot.scrollIntoView({ block: 'end', behavior: 'smooth' }), py = st().set.pinyin;
    const voice = run.mv ||= Math.floor(Math.random() * 2);
    for (const t of T) {
      if (t.who === 'A') {
        const txt = h('div', null, sentence(t, { py }), h('p.sub', null, t.jp)), show = h('button.link', { on: { click: () => { show.replaceWith(txt); } } }, '文字を見る');
        put(log, h('div.b', null, h('div.top', { style: 'display:flex;gap:12px;align-items:center' }, play1(t, sig), lv === 1 ? txt : show))); swap(foot); down();
        const r = await say(t, { sig }); if (r === 'blocked') toast('再生ボタンを押すと音が鳴ります。'); else if (r === 'failed') { blocked(r); if (show.isConnected) show.replaceWith(txt); }
        await V.wait(250, sig); continue;
      }
      const alts = [t, ...(t.alt || [])], box = h('div.b.me.now', null, h('p', null, h('b', null, t.jp))); put(log, box);
      if (lv === 1) put(box, sentence(t, { py }), h('div', null, play1({ a: [t.a[voice]] }, sig)));
      let timer = null; const res = await new Promise((yes, no) => {
        sig.addEventListener('abort', () => no(new DOMException('', 'AbortError')), { once: true });
        const sp = speak(ctx, alts, yes, { selfLabel: lv === 1 ? '声に出して言ったら、次へ' : undefined, giveup: lv === 1 ? 'とばす' : '答えを見る' });
        if (lv === 3) { const bar = h('div.count', { 'aria-hidden': 'true' }, h('i', { style: 'animation-duration:6s' })); foot.prepend(bar); timer = setTimeout(() => { bar.remove(); if (!sp.on) sp.stop(); }, 6000); const stop = () => { clearTimeout(timer); bar.remove(); }; foot.addEventListener('click', stop, { once: true }); }
        down();
      }).finally(() => clearTimeout(timer));
      box.classList.remove('now'); const { r, gave, late } = res; if (r || !gave) run.res.say++; if (!r && !gave) store.day({ say: 1 });
      if (r?.pass) { ok++; const a = alts[r.ti]; if (lv !== 1) put(box, sentence(a, { py })); put(box, h('p.sub', null, '通じました')); down(); await V.wait(700, sig); continue; }
      if (lv === 1 && !r) { ok += !gave; continue; }
      const nice = r ? alts[r.ti] : t; if (lv === 1) box.querySelector('.sent')?.parentElement.remove(); put(box, sentence(nice, { py, marks: marksOf(r) }), h('p.sub', null, late ? '時間切れです。手本を聞いて、声に出してから進みましょう。' : r ? ['聞こえた言葉：', zh(r.heard || '（なし）')] : '手本と比べて、言えていましたか。'));
      if (r) { const tp = tipsFor(nice, r); if (tp.length) put(box, h('ul.tips', null, tp)); }
      const go2 = await new Promise((yes, no) => {
        sig.addEventListener('abort', () => no(new DOMException('', 'AbortError')), { once: true });
        const f = nice.a ? nice : t; if (r || gave) swap(foot, main('会話を続ける', () => yes(false)), hearBtn(() => say(f, { f: f.a[voice], sig }).then(blocked), '手本を聞く'));
        else swap(foot, main('言えた', () => yes(true)), h('button.btn.wide', { on: { click: () => yes(false) } }, '言えなかった'), hearBtn(() => say(f, { f: f.a[voice], sig }).then(blocked), '手本を聞く')); grab(); down(); say(f, { f: f.a[voice], sig });
      }); ok += go2;
    }
    const pass = ok >= Math.ceil(mineN * 0.6); if (pass) st().talk[u.id] = Math.max(st().talk[u.id] || 0, lv); store.save(); if (lv === 3) store.grade('t:' + u.id, pass ? 3 : 1);
    run.res.talk = [ok, mineN, u, lv, pass];
    swap(foot, h('p', { role: 'status' }, h('b', null, `${mineN} 回のうち ${ok} 回、伝えられました。`), pass ? (lv < 3 ? ' 次は' + { 1: '手本を見ないで', 2: '間をあけずに' }[lv] + '話します。' : '') : ' 次も同じ段階を練習します。'), main('終わる', () => done()), h('button.btn.wide', { on: { click: () => copyAi(u) } }, 'AI と続きを話す（指示文をコピー）')); grab(); down();
  });
}
const play1 = (s, sig) => h('button.ico', { 'aria-label': '音を聞く', html: ICON.play, on: { click: () => say(s, { sig }).then(blocked) } });

/** 音声で話せる AI に渡す指示文。覚えた文だけを使わせて、会話を理解できる範囲に保つ */
function aiPrompt(u) {
  const k = U.flatMap(x => x.lines.filter((_, i) => st().cards[`${x.id}.${i}`]).map(l => l.han)), ln = k.length ? k : u.lines.map(l => l.han);
  return `あなたは中国語（普通話）の会話相手です。私は日本語を母語とする初級者です。音声で会話してください。\n\n場面：${u.talk.scene}\n目標：${u.goal}\n\n進め方\n- 1 回に話すのは 1 文だけ。ゆっくり、短く話す。\n- 下の「覚えた文」にある言い方を中心に使う。新しい語は 1 回に 1 つまで。\n- 私が言い終わるまで待つ。間違いがあれば、正しい言い方を 1 つだけ言い直し、私にもう一度言わせてから続ける。\n- 声調や発音の間違いで意味が変わるときは、必ず指摘する。\n- 私が日本語で答えたら、その内容を中国語でどう言うかを教え、私に言わせる。\n- 10 往復したら終わりにして、直すとよい点を日本語で 3 つ挙げる。\n\n覚えた文\n${ln.slice(-60).map(x => '- ' + x).join('\n')}\n\nでは、あなたから話し始めてください。`;
}
async function copyAi(u) {
  const t = aiPrompt(u); try { await navigator.clipboard.writeText(t); toast('コピーしました。ChatGPT や Claude の音声会話の前に貼り付けてください。'); }
  catch { const a = h('textarea', { readonly: true, rows: 8, style: 'width:100%', 'aria-label': 'AI への指示文' }); a.value = t; document.querySelector('.toast')?.remove(); (document.querySelector('.foot') || $).prepend(a); a.select(); }
}

/* ---------- 終わり ---------- */
function finish(run) {
  screen(true); const r = run.res, due = dueCards(U, st(), dayNo() + 1).length;
  const b = main('終わる', () => go(run.back));
  put($, h('div.stage', null, h('div.body', null, h('h1.ask', null, r.say ? `${r.say} 回、中国語を声に出しました` : '練習が終わりました'),
    h('ul.tips', null, r.neu > 0 && h('li', null, `新しく ${r.neu} 件を覚えました。言える文は ${strong()} 件です。`), r.ear[1] > 0 && h('li', null, `聞き分けは ${r.ear[1]} 問のうち ${r.ear[0]} 問正解でした。`), r.talk && h('li', null, `「${r.talk[2].title}」の会話で、${r.talk[1]} 回のうち ${r.talk[0]} 回伝えられました。`), h('li', null, due ? `明日は ${due} 件を思い出します。忘れかけた頃に思い出すと、長く残ります。` : '明日の復習はありません。新しい文に進みます。')),
    r.talk && h('button.btn.wide', { on: { click: () => copyAi(r.talk[2]) } }, 'AI と続きを話す（指示文をコピー）')), h('div.foot', null, b))); grab();
}

/* ---------- 場面 ---------- */
function units() {
  screen(); put($, h('h1.big', null, '場面'), h('p.sub', { style: 'margin-bottom:12px' }, '上から順に進みます。先の場面を選んで練習してもかまいません。'), h('ul.units', null, U.map((u, i) => { const x = unitState(u, st()); return h('li', null, h('button', { on: { click: () => unit(u) } }, h('b', null, `${i + 1}. ${u.title}`), h('span.n', null, x.done ? '修了' : x.known ? `${x.known} / ${x.total}` : ''), h('span.sub', null, u.goal))); })));
}
function unit(u) {
  const sig = screen(), ids = order(u), kn = ids.filter(i => st().cards[i]), un = ids.filter(i => !st().cards[i]), lv = Math.min(3, (st().talk[u.id] || 0) + 1), py = st().set.pinyin, one = (k, x) => start({ steps: [{ k, ...x }] }, 'units');
  put($, h('button.link.back', { on: { click: units } }, '場面の一覧へ'), h('h1.big', null, u.title), h('p.sub', null, u.goal),
    h('div.stack', { style: 'margin-top:18px' }, un.length > 0 && h('button.btn.go.wide', { on: { click: () => one('fresh', { ids: un.slice(0, 3) }) } }, `新しい文を ${Math.min(3, un.length)} 件覚える`), kn.length > 0 && h('button.btn.wide', { on: { click: () => one('recall', { ids: shuffle(kn).slice(0, 12) }) } }, `覚えた ${kn.length} 件を声に出す`)),
    h('h2', null, '会話'), h('p.sub', null, u.talk.scene), h('ul.units', null, [1, 2, 3].map(n => h('li', null, h('button', { on: { click: () => one('talk', { id: u.id, level: n }) } }, h('b', null, `${n}. ${LV[n][0]}`), h('span.n', null, n < lv || (st().talk[u.id] || 0) >= 3 ? '済み' : n === lv ? '次' : ''))))),
    h('h2', null, '基本の文'), h('ul.lines', null, u.lines.map(s => h('li', null, h('div.top', null, h('div', null, sentence(s, { size: 'sm', py }), h('p', null, s.jp), s.note && h('p.sub', null, noted(s.note))), play1(s, sig))))),
    h('h2', null, '入れ替えて使う型'), h('p', null, zh(u.frame.pat), '　', u.frame.jp), h('p.sub', null, noted(u.frame.note)), h('ul.lines', null, u.frame.fills.map(s => h('li', null, h('div.top', null, h('div', null, sentence(s, { size: 'sm', py }), h('p', null, s.jp)), play1(s, sig))))),
    h('h2', null, 'AI と自由に話す'), h('p.sub', null, '覚えた文だけを使うように指示する文をコピーします。音声で話せる AI に貼り付けて使ってください。'), h('button.btn.wide', { on: { click: () => copyAi(u) } }, '指示文をコピー'));
}

/* ---------- 音 ---------- */
const pc = r => r == null ? '未' : Math.round(r * 100) + '%';
function sounds() {
  screen(); const one = (k, x) => start({ steps: [].concat(k).map(q => ({ k: q, ...x })) }, 'sounds');
  put($, h('h1.big', null, '音'), h('p.sub', null, '2 音節の声調の組み合わせと、聞き分けの正解率です。押すと、その組だけを聞き分けと発音で練習します。'),
    h('div.grid', { style: 'margin-top:16px' }, S.pair.map(g => { const w = g[0], t33 = w.c[0] === 3 && w.c[1] === 3, r = t33 ? store.rate('mouth', pairKey(w)) : store.rate('ear', pairKey(w)); return h('button.cell', { 'aria-label': `${w.c.map(t => NAME[t]).join('、')} ${pc(r)}`, 'data-pair': w.c.join('-'), on: { click: () => one(t33 ? 'mouth' : ['ear', 'mouth'], t33 ? { n: 3, only: { pair: g } } : { n: 4, only: { pair: g } }) } }, h('span', { html: shapeSvg(w.t) }), h('span', { lang: 'zh-Hans' }, w.h), h('br'), pc(r)); })),
    h('h2', null, '1 音節の声調'), h('button.btn.wide', { on: { click: () => { st().seen.tones = false; one('tones', {}); } } }, '4 つの声調の説明を見る'),
    h('h2', null, '紛らわしい子音と母音'), h('p.sub', null, '日本語では区別しない音の組です。'), h('ul.units', null, S.contrast.map(c => h('li', null, h('button', { on: { click: () => contrast(c) } }, h('b', null, c.label), h('span.n', null, pc(store.rate('ear', c.id))), h('span.sub', null, c.how))))));
}
function contrast(c) {
  const sig = screen(); put($, h('button.link.back', { on: { click: sounds } }, '音の一覧へ'), h('h1.big', null, c.label), h('p', { style: 'margin:8px 0 16px' }, c.how), h('button.btn.go.wide', { on: { click: () => start({ steps: [{ k: 'ear', n: 8, only: { contrast: c } }] }, 'sounds') } }, '聞き分けを 8 問'),
    h('ul.lines', null, c.pairs.map(p => h('li', null, h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:12px' }, p.map(w => h('div.row', null, play1(w, sig), h('div', null, sentence(asSent(w), { size: 'sm', tap: false }), h('p.sub', null, w.g)))))))));
}

/* ---------- 設定 ---------- */
function settings() {
  screen(); const s = st().set, seg = (k, os, lab) => h('div.seg', { role: 'group', 'aria-label': lab }, os.map(([v, t]) => h('button', { 'aria-pressed': String(s[k] === v), on: { click: () => { s[k] = v; store.save(); settings(); } } }, t)));
  const sw = (k, t, d, off) => h('label.sw', null, h('input', { type: 'checkbox', checked: s[k] === true && !off, disabled: off, on: { change: e => { s[k] = e.target.checked; store.save(); } } }), h('span', null, h('b', null, t), h('br'), h('span.sub', null, d)));
  const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, on: { change: async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { if (f.size > 5e6) throw 0; const x = JSON.parse(await f.text()); if (!x || x.v !== 1 || !x.cards || typeof x.cards !== 'object' || Array.isArray(x.cards)) throw 0; store.s = merge(st(), clean(x)); store.save(); settings(); toast(`読み込みました。覚えた文は ${Object.keys(st().cards).filter(k => k[0] === 'u').length} 件です。`); } catch { toast('このファイルは読み込めません。書き出した記録のファイルを選んでください。'); } } } });
  put($, h('h1.big', { style: 'margin-bottom:20px' }, '設定'), h('div.set', null,
    h('div', null, h('span.lab', null, '1 回の練習の長さ'), seg('min', [[5, '5 分'], [10, '10 分'], [20, '20 分']], '練習の長さ')), h('div', null, h('span.lab', null, '手本の速さ'), seg('rate', [[0.7, 'ゆっくり'], [0.85, '少しゆっくり'], [1, 'ふつう']], '手本の速さ')),
    sw('asr', '音声認識で、通じたかを確かめる', V.asr.why === 'unsupported' ? 'このブラウザでは使えません。Chrome か Safari で開くと使えます。' : '声がブラウザの提供元（Google か Apple）に送られます。', V.asr.why === 'unsupported'), sw('pinyin', '拼音を表示する', '新しい文の最初の画面では、いつも表示します。'),
    h('div', null, h('span.lab', null, '学習の記録'), h('p.sub', { style: 'margin-bottom:10px' }, '記録はこの端末のブラウザの中だけにあります。iPhone と Mac で合わせるときは、書き出したファイルをもう一方で読み込んでください。'), h('div.row', null, h('button.btn', { on: { click: exportData } }, '書き出す'), h('button.btn', { on: { click: () => file.click() } }, '読み込む'), h('button.btn', { on: { click: resetAll } }, 'すべて消す')), file),
    h('div', null, h('span.lab', null, 'このアプリについて'), h('button.btn.wide', { on: { click: () => go('about') } }, '練習の組み立てと、根拠にした研究'))));
}
function exportData() { const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(st())], { type: 'application/json' })), download: `kaikou-${new Date().toLocaleDateString('sv')}.json` }); put(document.body, a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }
function resetAll() { if (confirm('学習の記録をすべて消します。元に戻せません。')) { store.reset(); settings(); toast('記録を消しました。'); } }
function about() { screen(); put($, h('button.link.back', { on: { click: () => go('set') } }, '設定へ'), ...ABOUT(h, zh)); }

/* ---------- 起動 ---------- */
async function boot() {
  store.load(); store.onchange = () => { if (!$.classList.contains('play')) go(location.hash.slice(1) in VIEWS ? location.hash.slice(1) : 'today'); };
  try {
    const [c, t, m, f] = await Promise.all([fetch('data/course.json').then(r => { if (!r.ok) throw 0; return r.json(); }), fetch('data/chars.json').then(r => { if (!r.ok) throw 0; return r.json(); }), import('./match.js'), import('./fsrs.js')]);
    U = c.units; S = c.sounds; U.forEach(u => { byId[u.id] = u; }); setTable(t); setTemplates(c.tones); NEXT = { near: m.near, preview: (x, g, d) => f.interval(f.next(x || null, x ? Math.max(0, d - x.last) : 0, g).s) };
    for (const x of S.contrast) { const k = { bp: 'b/p', dt: 'd/t', gk: 'g/k', jq: 'j/q', zhch: 'zh/ch', zc: 'z/c', shx: 'sh/x', zhj: 'zh/j', ssh: 'sh/s', rl: 'r/l', nng: 'n/ng', uv: 'u/ü', fh: 'f/h' }[x.id]; HOWTO[k] = x.how; } HOWTO['zh/z'] = HOWTO['ch/c'] = HOWTO['sh/s']; HOWTO['ch/q'] = HOWTO['zh/j'];
  } catch (e) { console.error(e); swap($, h('div.stack', null, h('h1.ask', null, '教材を読み込めませんでした'), h('p', null, '通信を確かめて、もう一度読み込んでください。'), h('button.btn.go', { on: { click: () => location.reload() } }, '読み込み直す'))); return; }
  go(location.hash.slice(1) in VIEWS ? location.hash.slice(1) : 'today');
  if (store.note === 'broken') toast('保存されていた記録が壊れていたため、新しく始めました。');
  addEventListener('hashchange', () => { const k = location.hash.slice(1); if (k in VIEWS) go(k); }); addEventListener('pagehide', clock);
}
// 画面を移ると、待っていた処理は AbortError で終わる。異常ではないので記録に出さない
addEventListener('unhandledrejection', e => { if (V.isAbort(e.reason)) e.preventDefault(); });
boot();
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.__k = { store, V, start, get U() { return U; }, get S() { return S; }, go, unit, build, judge };
