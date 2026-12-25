"""音声を作り直さずに、course.txt の説明（補足・型の説明・文法解説）と、音声のない「別の言い方」だけを course.json に入れ直す。
文そのものを変えたときは音声も要るので、build.py を使う。使い方: notes.py"""
import json,os
from parse import course
P=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../site/data/course.json'); O=json.load(open(P,encoding='utf8')); C=course(); n=0
assert [u['id'] for u in C]==[u['id'] for u in O['units']],'場面が変わっている。build.py を使う'
for a,b in zip(C,O['units']):
    for x,y in [(a['lines'],b['lines']),(a['frame']['fills'],b['frame']['fills']),(a['talk']['turns'],b['talk']['turns'])]:
        assert [s['han'] for s in x]==[s['han'] for s in y],(a['id'],'文が変わっている。build.py を使う')
        for s,t in zip(x,y):
            t['jp']=s['jp']
            for k in ('note','gr'):
                if k in s: t[k]=s[k]; n+=1
            if 'alt' in s: t['alt']=[{k:v for k,v in a.items() if k not in ('ph','id')} for a in s['alt']]
    b['frame']['note']=a['frame']['note']; b['title'],b['goal']=a['title'],a['goal']; b['talk']['scene']=a['talk']['scene']
json.dump(dict(units=O['units'],sounds=O['sounds']),open(P,'w',encoding='utf8'),ensure_ascii=False,separators=(',',':')); print('説明',n,'件',round(os.path.getsize(P)/1e3),'KB')
