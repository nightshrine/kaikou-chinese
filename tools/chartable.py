"""音声認識の結果（漢字）を拼音に直すための表。GB2312 の漢字の全部の読みを、音節ごとにまとめる"""
import json,os,re
from pypinyin import pinyin,Style
T={}
for a in range(0xb0,0xf8):
    for b in range(0xa1,0xff):
        try: c=bytes([a,b]).decode('gb2312')
        except UnicodeDecodeError: continue
        for p in pinyin(c,style=Style.TONE3,heteronym=True,neutral_tone_with_five=True)[0]:
            p=p.replace('ü','v')
            if re.fullmatch('[a-z]+[1-5]',p): T.setdefault(p,[]).append(c)
o=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../site/data/chars.json')
json.dump({k:''.join(v) for k,v in sorted(T.items())},open(o,'w'),ensure_ascii=False,separators=(',',':'))
print(len(T),sum(map(len,T.values())),os.path.getsize(o))
