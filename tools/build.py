"""採用した音声を mp3 にし、教材・音声・声調の型紙を 1 つの course.json にまとめる
使い方: build.py <合成済みの wav があるフォルダ>"""
import sys,os,json,subprocess
from concurrent.futures import ThreadPoolExecutor
from parse import course,sounds
D=sys.argv[1]; R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../site'); sel=json.load(open(f'{D}/select.json')); todo={}
def mp(o): f=f'{o[:6]}/{o[7:]}.mp3'; todo[o]=f; return f
def att(x):
    s=sel[x['id']]; x['a']=[mp(o) for o in s['a']]; x['m']=s['m']; assert x['a'] and x['m'],x; [x.pop(k,None) for k in('ph','id')]; return x
C=course();S=sounds()
for u in C:
    for s in u['lines']+u['frame']['fills']+u['talk']['turns']:
        att(s)
        for a in s.get('alt',[]): [a.pop(k,None) for k in('ph','id')]
    for t in u['talk']['turns']: t.pop('m',None)
    for t in u['frame']['fills']: t.pop('m',None)
for w in [w for g in S['mono']+S['pair'] for w in g]+[w for c in S['contrast'] for p in c['pairs'] for w in p]: att(w)
json.dump(dict(units=C,sounds=S,tones=json.load(open(f'{D}/tones.json'))),open(f'{R}/data/course.json','w'),ensure_ascii=False,separators=(',',':'))
def enc(k):
    o,f=k; p=f'{R}/audio/{f}'; os.makedirs(os.path.dirname(p),exist_ok=True)
    if not os.path.exists(p) or os.path.getmtime(p)<os.path.getmtime(f'{D}/{o}.wav'): subprocess.run(['ffmpeg','-y','-loglevel','error','-i',f'{D}/{o}.wav','-ac','1','-ar','24000','-c:a','libmp3lame','-b:a','40k',p],check=True)
with ThreadPoolExecutor(8) as ex: list(ex.map(enc,todo.items()))
use=set(todo.values()); old=[os.path.join(a,f) for a,_,fs in os.walk(f'{R}/audio') for f in fs if os.path.relpath(os.path.join(a,f),f'{R}/audio') not in use]; [os.remove(f) for f in old]
sz=sum(os.path.getsize(f'{R}/audio/{f}') for f in use); print('音声',len(use),'件',round(sz/1e6,1),'MB','不要になった音声',len(old),'course.json',round(os.path.getsize(f'{R}/data/course.json')/1e3),'KB')
