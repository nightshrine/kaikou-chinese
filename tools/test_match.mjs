import assert from 'assert'; import fs from 'fs'; import { setTable, compare, best, normalize, near } from '../site/js/match.js';
setTable(JSON.parse(fs.readFileSync(new URL('../site/data/chars.json', import.meta.url))));
const P = { 我: 'wo3', 喜: 'xi3', 欢: 'huan5', 听: 'ting1', 音: 'yin1', 乐: 'yue4', 不: 'bu4', 住: 'zhu4', 在: 'zai4', 东: 'dong1', 京: 'jing1', 三: 'san1', 点: 'dian3', 可: 'ke3', 以: 'yi3', 吗: 'ma5', 要: 'yao4', 两: 'liang3', 杯: 'bei1', 啤: 'pi2', 酒: 'jiu3', 去: 'qu4', 哪: 'na3', 里: 'li3', 谢: 'xie4', 你: 'ni3', 好: 'hao3', 是: 'shi4', 工: 'gong1', 程: 'cheng2', 师: 'shi1', 没: 'mei2', 过: 'guo5', 一: 'yi1', 共: 'gong4', 百: 'bai3', 二: 'er4', 十: 'shi2', 块: 'kuai4' };
const t = s => [...s].map(h => ({ h, b: P[h].slice(0, -1), c: +P[h].slice(-1), t: +P[h].slice(-1) })), c = (a, b) => compare(t(a), b);
assert(c('我喜欢听音乐', '我喜欢听音乐。').pass); assert(c('我喜欢听音乐', '我喜欢听音乐。').score === 1);
assert(!c('我喜欢听音乐', '我不喜欢听音乐').pass, '否定が増えた'); assert(c('我喜欢听音乐', '我不喜欢听音乐').flip);
assert(!c('我没去过', '我去过').pass, '否定が抜けた'); assert(c('三点可以吗', '3点可以吗?').pass, '数字'); assert(c('三点可以吗', '3:00可以吗').pass, '時刻');
assert(c('我要两杯啤酒', '我要2杯啤酒').pass, '2 杯'); assert(c('一共一百二十块', '一共120块').pass, '120'); assert(c('你去哪里', '您去哪儿').pass, '哪儿');
const z = c('我住在东京', '我处在东京'); assert.equal(z.syl[1].k, 'near'); assert.deepEqual(near('zhu', 'chu'), ['zh', 'ch']); assert.deepEqual(near('lu', 'lv'), ['u', 'ü']); assert.equal(near('ma', 'ta'), null);
assert.equal(c('我是工程师', '我是工程是').syl[4].k, 'tone'); for (const x of ['', ' ', '。。。', 'hello world', '😀', null, undefined, '123456789012', 'あいう', '好'.repeat(5000)]) { const r = c('你好', x); assert(Number.isFinite(r.score) && r.score >= 0 && r.score <= 1 && !r.pass, String(x).slice(0, 9)); assert.equal(r.syl.length, 2); }
assert(c('你好', '嗯你好').pass); assert(!c('你好', '好').pass); assert(!c('谢谢', '你好').pass); const b = best([t('我去'), t('我去过')], ['你好', '我去过']); assert(b.pass && b.ti === 1);
assert.equal(normalize('10'), '十'); assert.equal(normalize('105'), '一百零五'); assert.equal(normalize('250'), '二百五十'); assert.equal(normalize('0'), '零'); assert.equal(normalize('2024'), '二千零二十四'); console.log('match OK');
