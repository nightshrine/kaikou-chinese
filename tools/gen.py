"""ジョブ一覧（json）を読み、音声を合成して wav と音節の時刻を書き出す。
使い方: gen.py <jobs.json> <出力先> <モデルの場所> <自分の番号> <全体の数>
ジョブ: {out, ph, voice, speed, cut?:[a,b]}  cut は ph の中の位置。語だけを切り出すときに使う"""
import sys,os,json,numpy as np,soundfile as sf
J,OUT,M,k,n=sys.argv[1],sys.argv[2],sys.argv[3],int(sys.argv[4]),int(sys.argv[5])
import onnxruntime as ort
from kokoro_onnx import Kokoro
o=ort.SessionOptions(); o.intra_op_num_threads=2; o.log_severity_level=3
K=Kokoro.from_session(ort.InferenceSession(f'{M}/kokoro-v1.1-zh.onnx',o,providers=['CPUExecutionProvider']),f'{M}/voices-v1.1-zh.bin',vocab_config=f'{M}/config.json')
def syls(ph):
    r=[];s=None
    for i,c in enumerate(ph):
        if c in '12345': r.append((s,i-1,i)); s=None
        elif c in '/,.!? ': s=None
        elif s is None: s=i
    return r
meta={}
for j in json.load(open(J))[k::n]:
    a,sr,T=K.create_timed(j['ph'],voice=j['voice'],speed=j.get('speed',.9),is_phonemes=True)
    assert len(T)==len(j['ph']),(len(T),j)
    S=[(T[x].start,T[y].start,T[z].end) for x,y,z in syls(j['ph']) if not j.get('cut') or j['cut'][0]<=x<j['cut'][1]]
    if j.get('cut'):
        s0=max(0,S[0][0]-.02); s1=min(len(a)/sr,S[-1][2]+.02)
    else:
        w=np.abs(a); idx=np.nonzero(w>w.max()*.01)[0]; s0=max(0,idx[0]/sr-.04); s1=min(len(a)/sr,idx[-1]/sr+.12)
    b=a[int(s0*sr):int(s1*sr)].copy(); f=int(.012*sr); b[:f]*=np.linspace(0,1,f); g=int((.03 if j.get('cut') else .02)*sr); b[-g:]*=np.linspace(1,0,g)
    b*=.82/max(1e-6,np.abs(b).max()); sf.write(f"{OUT}/{j['out']}.wav",b,sr,subtype='PCM_16')
    meta[j['out']]=dict(d=round(len(b)/sr,3),s=[[round(max(0,t-s0),3) for t in x] for x in S])
json.dump(meta,open(f'{OUT}/meta_{k}.json','w'))
