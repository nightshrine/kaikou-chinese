// ブラウザでの通し確認に使う、偽のマイクと自動操作。公開物（site/）には含めない。
// 使い方: 手元のサーバーでリポジトリの直下を配り、/site/ を開いてから await import('/tools/ui_mock.js')
const K = () => window.__k;
export const T = { mic: 'model', log: [], err: [], url: null };
window.T = T;
addEventListener('error', e => T.err.push('error ' + e.message + ' ' + (e.filename || '').split('/').pop() + ':' + e.lineno));
addEventListener('unhandledrejection', e => { if (e.reason?.name !== 'AbortError') T.err.push('reject ' + (e.reason?.stack || e.reason)); });
const ce = console.error; console.error = (...a) => { T.err.push('console ' + a.map(x => x?.stack || x).join(' ')); ce(...a); };

/* 音声認識は使わない約束。呼ばれたらエラーとして残す */
window.SpeechRecognition = window.webkitSpeechRecognition = class { constructor() { T.err.push('音声認識が呼ばれた'); throw new Error('no asr'); } };

/* マイク。model = 手本の音をそのまま流す */
let ac;
const gum = async () => {
  const m = T.mic; T.log.push('mic ' + m); const no = n => { throw new DOMException(n, n); };
  if (m === 'denied') no('NotAllowedError'); if (m === 'nomic') no('NotFoundError'); if (m === 'busy') no('NotReadableError');
  if (m === 'hang') return new Promise(() => { });
  ac ||= new AudioContext(); await ac.resume(); const d = ac.createMediaStreamDestination(), z = ac.createConstantSource(); z.offset.value = 0; z.connect(d); z.start();
  if (m === 'noise') { const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), x = b.getChannelData(0); for (let i = 0; i < x.length; i++) x[i] = Math.random() * .4 - .2; const s = ac.createBufferSource(); s.buffer = b; s.connect(d); s.start(ac.currentTime + .4); }
  if (m === 'model' || m === 'wrong' || m === 'lost') { const u = m === 'wrong' ? T.url2 : T.url; const b = await ac.decodeAudioData(await (await fetch(u)).arrayBuffer()), s = ac.createBufferSource(); s.buffer = b; s.connect(d); s.start(ac.currentTime + .5); }
  if (m === 'lost') setTimeout(() => { const t = d.stream.getAudioTracks()[0]; t.stop(); t.dispatchEvent(new Event('ended')); }, 700);
  return d.stream;
};
Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: gum } });

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const text = () => document.getElementById('app').innerText.replace(/\n+/g, ' / ').slice(0, 400);
export const btn = t => [...document.querySelectorAll('#app button, nav button')].find(b => !b.disabled && !b.hidden && b.innerText.includes(t));
export const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = f(); if (v) return v; await sleep(40); } return null; };
Object.assign(T, { sleep, text, btn, until });

/** 新しく出た内容が、下の固定ボタンに隠れたままになっていないか。隠れていたら T.hid に残す（長くて入りきらず、先頭が画面の上端にあるものは除く） */
T.hid = {}; T.instant = () => { const f = window.scrollBy; window.scrollBy = o => f.call(window, { ...o, behavior: 'instant' }); T.instant = () => { }; };
T.cover = () => {
  const f = document.querySelector('.foot'), b = document.querySelector('.stage .body'); if (!f || !b) return; const lim = f.getBoundingClientRect().top;
  for (const e of [b.querySelector('.log')?.lastElementChild, ...b.querySelectorAll(':scope>[aria-live]'), document.querySelector('.grades') && b.lastElementChild]) {
    if (!e) continue; const r = e.getBoundingClientRect(), px = Math.round(Math.min(r.bottom - lim, r.top - 12)); if (r.height && px > 1) { const k = (document.querySelector('.kick,.ask')?.textContent || '会話').slice(0, 24); T.hid[k] = Math.max(T.hid[k] || 0, px); }
  }
};

/** 練習を最後まで自動で進める。self = 自己評価で「言えた」を選ぶ割合、gram = 会話の「文法を見る」を開く。途中の画面は T.seen、選んだ評価は T.judged に残る */
T.seen = new Set(); T.trace = [];
const vis = b => b && b.isConnected && !b.disabled && !b.closest('[hidden]') && getComputedStyle(b).display !== 'none';
export async function drive({ self = 0.7, gram = true, max = 400000, stopAt = null, rec = true } = {}) {
  const t0 = Date.now(); let last = '', same = 0; T.judged = []; T.gram = 0; T.done = false; T.result = null; T.instant();
  // 手本の音を覚えておき、偽のマイクから流す
  if (!window._p) { const A = window.HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { T.lastSrc = this.src; return A.call(this); }; window._p = 1; }
  while (Date.now() - t0 < max) {
    await sleep(120); T.cover(); const app = document.getElementById('app'), tx = app.innerText;
    if (!app.classList.contains('play')) { T.result = '練習画面を抜けた: ' + tx.slice(0, 80); break; }
    const sig = tx.slice(0, 160); same = sig === last ? same + 1 : 0; last = sig; if (same > 260) { T.result = '止まった: ' + tx.slice(0, 300); break; }
    const kick = document.querySelector('.kick')?.textContent || document.querySelector('.ask')?.textContent || ''; T.seen.add(kick);
    if (stopAt && tx.includes(stopAt)) { T.result = 'ここで停止: ' + stopAt; break; }
    const b = t => [...app.querySelectorAll('button')].find(x => vis(x) && x.innerText.includes(t));
    if (app.querySelector('.hear')) { const n = b('次へ'); if (n) { n.click(); continue; } const o = [...app.querySelectorAll('.opt')].filter(vis); if (o.length) { await sleep(300); o[Math.floor(Math.random() * o.length)].click(); } continue; }
    // アプリが答えを勧めていないか。自己評価のボタンは、どれも同じ見た目のはず
    const pair = [b('言えなかった'), b('言えた')], gs = [...app.querySelectorAll('.grades button')]; for (const set of [pair, gs]) if (set.filter(Boolean).length > 1 && new Set(set.map(x => x.className)).size > 1) T.err.push('評価の見た目が違う ' + set.map(x => x.className));
    if (/通じました|惜しい|に近い動き|時間切れ|聞こえた言葉/.test(tx)) T.err.push('アプリの判定が残っている ' + tx.slice(0, 80));
    if (gram) { const q = [...app.querySelectorAll('.log .link')].filter(x => vis(x) && x.textContent === '文法を見る'); for (const x of q) { x.click(); T.gram++; T.cover(); if (!x.parentElement.querySelector('.gram li')) T.err.push('文法が出ない'); } }
    if (gs.length) { const g = Math.random() < self ? 3 + Math.floor(Math.random() * 2) : 1 + Math.floor(Math.random() * 2); T.judged.push(g); gs[g - 1].click(); continue; }
    const rb = b('録音する'); if (rb && rec && !rb.innerText.includes('もう一度')) { T.url = T.lastSrc || T.url; rb.click(); await until(() => !rb.classList.contains('on') || !rb.isConnected, 14000); continue; }
    if (pair[0] && pair[1]) { const v = Math.random() < self; T.judged.push(v); pair[+v].click(); await sleep(30); continue; }
    const act = ['聞き分けに進む', '自分で組み立ててみる', '会話を始める', '声に出して言ったら、次へ', '声に出して言ったら、答えを見る', '終わる'].map(b).find(Boolean);
    if (act) { T.trace.push(act.innerText.split('\n')[0]); act.click(); if (act.innerText.includes('終わる') && !app.querySelector('.log')) { await sleep(200); T.result = '終わった'; break; } continue; }
    const n = b('とばす') || b('次へ'); if (n) n.click();
  }
  T.done = true; T.result ||= '時間切れ'; return T.result;
}
T.drive = drive;

/** 音の再生をすぐ終わらせて、通し確認を速くする。mode: ok / fail / blocked / hang */
T.fast = (mode = 'ok') => { window._p = 1; HTMLMediaElement.prototype.play = function () { T.lastSrc = this.src; T.plays = (T.plays || 0) + 1; if (mode === 'blocked') return Promise.reject(new DOMException('x', 'NotAllowedError')); if (mode === 'fail') { setTimeout(() => this.onerror?.(new Event('error')), 15); return Promise.reject(new DOMException('x', 'NotSupportedError')); } if (mode === 'hang') return new Promise(() => { }); setTimeout(() => this.onended?.(new Event('ended')), 15); return Promise.resolve(); }; };

/** steps を最後まで進めて結果を 1 行にする */
T.go = async (name, steps, opt = {}) => { const e0 = T.err.length; K().start({ steps }, opt.back || 'units'); await sleep(150); const r = await drive({ max: 60000, ...opt }); const say = [...document.querySelectorAll('.toast')].map(x => x.innerText).join(); (T.out ||= []).push(`${name}: ${r}${say ? ' 【' + say + '】' : ''}${T.err.length > e0 ? ' !! ' + T.err.slice(e0).join(' | ') : ''}`); };

/** でたらめに押す。n 回、ボタン・キー・戻る・タブ移動を混ぜる */
T.monkey = async (n = 600, gap = 25) => {
  const ks = [' ', 'Enter', 'ArrowRight', 'ArrowDown', '1', '2', '3', '4', 'Escape', 'Tab', 'a', 'd', 'h', 'f'], hist = []; window.confirm = () => Math.random() < .3; let blank = 0;
  HTMLAnchorElement.prototype.click = function () { }; HTMLInputElement.prototype.click = function () { if (this.type !== 'file') this.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); };
  for (let i = 0; i < n; i++) {
    const q = Math.random(); if (Math.random() < .1) { T.mic = ['model', 'noise', 'zero', 'busy', 'lost', 'nomic', 'denied'][Math.floor(Math.random() * 7)]; T.url = T.lastSrc; }
    if (q < .72) { const bs = [...document.querySelectorAll('button,input,label.sw')].filter(vis); const b = bs[Math.floor(Math.random() * bs.length)]; if (b) { hist.push(b.innerText?.slice(0, 12)); b.click(); if (Math.random() < .2) b.click(); } }
    else if (q < .95) { const k = ks[Math.floor(Math.random() * ks.length)]; hist.push('key ' + k); (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); }
    else { location.hash = ['today', 'units', 'sounds', 'set', 'about', 'nothing', ''][Math.floor(Math.random() * 7)]; hist.push('hash'); }
    await sleep(Math.random() * gap * 2); if (document.getElementById('app').innerText.trim().length < 5) blank++;
  }
  return { blank, last: hist.slice(-8) };
};

/** 主な画面を順に出して、横へのはみ出し・切れた文字・小さすぎるボタンを探す */
T.layout = async () => {
  const bad = [], chk = n => { const W = document.documentElement.clientWidth; if (document.documentElement.scrollWidth > W) bad.push(n + ' 横にはみ出し ' + document.documentElement.scrollWidth); for (const e of document.querySelectorAll('#app *, .toast, nav button')) { const r = e.getBoundingClientRect(); if (!r.width || getComputedStyle(e).visibility === 'hidden') continue; if (r.right > W + 1 || r.left < -1) bad.push(`${n} ${e.className || e.tagName} 右 ${Math.round(r.right)}`); if (e.tagName === 'BUTTON' && !e.classList.contains('w') && (r.height < 43 || r.width < 43)) bad.push(`${n} 小さいボタン ${e.innerText.slice(0, 8)} ${Math.round(r.width)}x${Math.round(r.height)}`); if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1) bad.push(`${n} ボタンの文字が切れる ${e.innerText.slice(0, 10)}`); if (/^\s*(false|null|undefined|NaN)\s*$/.test(e.childElementCount ? '' : e.textContent)) bad.push(n + ' ' + e.textContent); } if (/undefined|NaN|\bfalse\b|\bnull\b|\[object/.test(document.getElementById('app').innerText)) bad.push(n + ' 変な文字'); };
  const G = K().go, U = K().U, S = K().S, leave = async () => { document.querySelector('.x')?.click(); await sleep(30); };
  for (const v of ['today', 'units', 'sounds', 'set', 'about']) { G(v); await sleep(40); chk(v); }
  for (const u of U) { K().unit(u); await sleep(20); chk('unit ' + u.id); K().talkNotes(u); await sleep(20); chk('文法 ' + u.id); }
  G('sounds'); for (let i = 0; i < S.contrast.length; i++) { [...document.querySelectorAll('.units button')][i].click(); await sleep(20); chk('contrast ' + i); G('sounds'); }
  const run = async (n, steps, after) => { K().start({ steps }, 'units'); await sleep(420); chk(n); if (after) { await after(); chk(n + ' あと'); } await leave(); };
  await run('tones', [{ k: 'tones' }]); for (const o of [S.pair[3], S.pair[7]]) await run('ear', [{ k: 'ear', n: 1, only: { pair: o } }], async () => { document.querySelectorAll('.opt')[1].click(); await sleep(150); });
  for (const c of S.contrast) await run('ear ' + c.id, [{ k: 'ear', n: 1, only: { contrast: c } }], async () => { document.querySelectorAll('.opt')[0].click(); await sleep(150); });
  await run('mouth', [{ k: 'mouth', n: 1, only: { pair: S.pair[5] } }]);
  const go = () => document.querySelector('.foot .mic').click(), open = () => document.querySelectorAll('.log .link').forEach(x => x.click());
  for (const u of U) { const long = u.lines.map((l, i) => [l.w.reduce((n, w) => n + w.t.length, 0), i]).sort((a, b) => b[0] - a[0])[0][1], id = `${u.id}.${long}`; await run('recall ' + id, [{ k: 'recall', ids: [id] }], async () => { go(); await sleep(250); }); }
  for (const u of U) { const id = 'f:' + u.id; await run('frame ' + id, [{ k: 'fresh', ids: [id] }]); }
  for (const u of U.filter((_, i) => i % 3 === 0)) for (const l of [1, 3]) await run(`talk ${u.id} ${l}`, [{ k: 'talk', id: u.id, level: l }], async () => { btn('会話を始める').click(); await sleep(700); open(); await sleep(50); chk(`talk ${u.id} ${l} 文法`); go(); await sleep(300); open(); await sleep(50); });
  return [...new Set(bad)];
};
