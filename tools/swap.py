"""弱い文を、別の話者の声のほうが良ければ差し替える（jobs.json を書き換える）"""
import sys,json,os,subprocess
D=sys.argv[1]; J=json.load(open(D+'/jobs.json')); S=json.load(open(D+'/sent_score.json')); n=0
base=json.load(open(D+'/jobs.json'))
for j in J:
    k=j['out']
    if S.get(k,1)<.55:
        for v in ('zm_095','zf_028','zf_006'):
            o=v+k[6:]
            if v[:2]==k[:2] and os.path.exists(f'{D}/{o}.wav') and S.get(o,0)>S[k]: print(k,S[k],'→',o,S[o]); j['out']=o; j['voice']=v; n+=1; break
json.dump(J,open(D+'/jobs.json','w')); print('差し替え',n)
