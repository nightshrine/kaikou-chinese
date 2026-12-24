"""本番の音声ジョブを作る。文は主役 2 話者、会話の相手は場面ごとの 1 話者、単語は候補 10 話者（検査に通った声だけを後で採用）"""
import sys,json,os; from parse import course,sounds; from carrier import carry
MAIN={'f':'zf_003','m':'zm_020'}; GUEST=['zf_028','zm_095','zf_006','zm_095','zf_018','zm_034']
POOL=['zf_003','zf_028','zf_006','zf_018','zf_032','zm_020','zm_095','zm_063','zm_034','zm_081']
C=course();S=sounds();J={};W={};H={}
def add(j): J.setdefault(j['out'],j)
for k,u in enumerate(C):
    for s in u['lines']+u['frame']['fills']+[t for t in u['talk']['turns'] if t['who']=='B']:
        for v in MAIN.values(): add(dict(out=f"{v}_{s['id']}",ph=s['ph'],voice=v))
    for s in u['lines']+u['frame']['fills']+u['talk']['turns']: H[s['id']]=[s['han'],[t for w in s['w'] for t in w['t']]]
    for s in u['talk']['turns']:
        if s['who']=='A': v=GUEST[k%len(GUEST)]; add(dict(out=f"{v}_{s['id']}",ph=s['ph'],voice=v))
for w in [w for g in S['mono']+S['pair'] for w in g]+[w for c in S['contrast'] for p in c['pairs'] for w in p]:
    W[w['id']]=dict(h=w['h'],t=w['t'])
    for v in POOL: add(carry(w,v,f"{v}_{w['id']}"))
json.dump(list(J.values()),open(sys.argv[1],'w')); json.dump(W,open(sys.argv[1]+'.words','w'),ensure_ascii=False); json.dump(H,open(os.path.join(os.path.dirname(sys.argv[1]),'han.json'),'w'),ensure_ascii=False); print(len(J),'件（うち単語',len(W),'×',len(POOL),'）')
