# 开口（kāikǒu）

日本語話者の初級者が、中国語を話せるようになるための練習アプリ。静的な HTML / JS だけで動く（ビルドなし）。

公開 URL: https://nightshrine.github.io/kaikou-chinese/

学習の記録は、開いた端末のブラウザの中だけに保存する。声調の練習で録音した声も端末の中だけで調べる。
音声認識を使うと、話した声がブラウザの提供元（Chrome なら Google、Safari なら Apple）に送られる。最初に画面で確かめ、使わないことも選べる。

## 練習の流れ

1 回 5・10・20 分。復習がたまっている日は、新しい文を自動で減らす。

1. 耳：大勢の声で声調と紛らわしい音を聞き分ける
2. 口：自分の声の高さを図にして、手本に重ねる
3. 思い出す：日本語を見て、前に覚えた文を中国語で言う（復習日は FSRS-6 で計算）
4. 新しい文：聞く、まねる、見ないで言う
5. 会話：同じ会話を、手本あり・手本なし・時間制限つきの順に繰り返す

根拠にした研究と限界は、アプリの「設定」→「練習の組み立てと、根拠にした研究」に書いてある。

## 手元で動かす

マイクは https か localhost でしか使えないので、ファイルを直接開かずにサーバーを立てる。

```sh
python3 -m http.server 8791 --bind 127.0.0.1 --directory site
# http://localhost:8791/ を開く
```

## 構成

```
site/                そのまま GitHub Pages に公開されるフォルダ
  index.html
  css/style.css
  js/
    app.js           画面と練習の進行
    plan.js          その日の練習の組み立て
    store.js         学習の記録（localStorage）
    fsrs.js          復習日の計算
    voice.js         再生・録音・音声認識。同時に動かないよう、必ずここを通す
    rec-worklet.js   マイクの波形を受け取る AudioWorklet
    pitch.js         声の高さを測る
    tone.js          声調の判定
    match.js         音声認識の結果と手本を、拼音で比べる
    ui.js            画面の部品と声調の図
    about.js         根拠の研究の説明
  data/course.json   教材（tools/build.py が作る）
  data/chars.json    漢字の読みの表（tools/chartable.py が作る）
  audio/             手本の声（合成音声）
tools/               教材の元データ、音声の作り直し、テスト
```

## テスト

```sh
npm test
```

画面の通し確認は、リポジトリの直下を配って行う。偽のマイクと偽の音声認識を差し込み、最後まで自動で進める。

```sh
python3 -m http.server 8791 --bind 127.0.0.1
# http://localhost:8791/site/ を開き、開発者ツールで次を実行する
#   await import('/tools/ui_mock.js'); T.fast()
#   await T.go('通し', [{ k: 'fresh', ids: ['u1.0', 'u1.1'] }])   練習を最後まで進める
#   await T.layout()                                             表示のはみ出しを探す
#   await T.monkey(1000)                                         でたらめに押す
#   T.err                                                        起きたエラー
```

## 教材を直す

`tools/course.txt`（場面と文）、`tools/lexicon.txt`（語の読みと意味）、`tools/sounds.txt`（聞き分け用の語）を直し、音声と `course.json` を作り直す。
ffmpeg と、Python の `kokoro-onnx` `misaki[zh]` `pypinyin` `soundfile` が要る。モデル（`kokoro-v1.1-zh.onnx`、`voices-v1.1-zh.bin`、`config.json`）は [kokoro-onnx の配布ページ](https://github.com/thewh1teagle/kokoro-onnx/releases) から取る。

```sh
W=<音声の作業フォルダ>  M=<モデルのフォルダ>
python tools/parse.py                     # 教材の検査
python tools/jobs.py $W/jobs.json         # 作る音声の一覧
python tools/gen.py $W/jobs.json $W $M 0 1   # 合成（最後の 2 つは分担の番号と全体の数）
node tools/score_sent.mjs $W && python tools/swap.py $W   # 声調の形が弱い文を、別の声に替える
node tools/select.mjs $W                  # 声調の形が合っている声だけを選ぶ
node tools/eval_tone.mjs $W write         # 声調の型紙を作る
python tools/build.py $W                  # mp3 と course.json を作る
```

`node tools/eval_tone.mjs $W 0` で、声調の判定がどれだけ正しいかを測れる。

## 公開

`main` に入ると GitHub Actions が `site/` を GitHub Pages に公開する。直すときはブランチを切り、PR を作る。

## 使っているもの

- 手本の声：[Kokoro-82M-v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh)（Apache 2.0）
- 復習日の計算：[FSRS](https://github.com/open-spaced-repetition)
- 漢字の読み：[pypinyin](https://github.com/mozillazg/python-pinyin)（MIT）
