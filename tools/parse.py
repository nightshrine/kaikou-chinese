"""course.txt / sounds.txt / lexicon.txt を読み、検査して dict にする"""
import re,sys,json,hashlib,os
from zh import *
H=os.path.dirname(os.path.abspath(__file__))
rd=lambda f:open(os.path.join(H,f),encoding='utf8').read().splitlines()
PUN='，。！？、'
def lexicon():
    L={}
    for ln in rd('lexicon.txt'):
        if not ln.strip() or ln[0]=='#': continue
        w,p,g=ln.split('\t'); sy=[syl(x) for x in p.split()]
        han=re.sub('（.*?）','',w)
        assert len(han)==len(sy),ln; assert w not in L,('重複',w)
        L[w]=dict(han=han,syl=sy,g=g)
    return L
LEX=lexicon(); USED=set()
def sentence(txt):
    """'我 想 喝 咖啡 。' → 語の列と音素"""
    toks=txt.split(); words=[];chars=[];syls=[];br=set();ph='';seq=[]
    for t in toks:
        if t in PUN: br.add(len(chars)-1); seq.append(('p',t)); words[-1]['p']=words[-1].get('p','')+t; continue
        assert t in LEX,('語彙にない',t,txt); USED.add(t); e=LEX[t]
        words.append(dict(h=e['han'],n=len(e['syl']),g=e['g'])); chars+=e['han']; syls+=e['syl']; seq.append(('w',len(e['syl'])))
    show,real=sandhi(chars,syls,br); i=0
    for w in words:
        w['py']=' '.join(mark(syls[k][0],show[k]) for k in range(i,i+w['n'])); w['t']=real[i:i+w['n']]; w['b']=[syls[k][0] for k in range(i,i+w['n'])]; w['c']=[syls[k][1] for k in range(i,i+w['n'])]; i+=w['n']
    i=0
    for k,(a,v) in enumerate(seq):
        if a=='w':
            if ph and ph[-1] not in ' ,.!?': ph+='/'
            ph+=''.join(phon(syls[j][0],real[j]) for j in range(i,i+v)); i+=v
        else: ph+={'，':', ','。':'.','！':'!','？':'?','、':', '}[v]+(' ' if v!='，' and k<len(seq)-1 else '')
    ph=ph.replace('  ',' ').strip()
    han=''.join(w['h']+w.get('p','') for w in words)
    return dict(id=hashlib.sha1((han+ph).encode()).hexdigest()[:8],han=han,w=[{k:v for k,v in w.items() if k!='n'} for w in words],ph=ph)
def word(h,ps,jp):
    sy=[syl(p) for p in ps]; assert len(h)==len(sy),h
    show,real=sandhi(list(h),sy,set()); ph=''.join(phon(b,t) for (b,_),t in zip(sy,real))+'.'
    return dict(id=hashlib.sha1((h+ph).encode()).hexdigest()[:8],h=h,py=' '.join(mark(b,t) for (b,_),t in zip(sy,show)),c=[t for _,t in sy],t=real,b=[b for b,_ in sy],g=jp,ph=ph)
JPWORD={'動詞','場所','数','時間','形容詞','声','名詞','物'}
def note(t):
    '''説明文の中の中国語を ⟦⟧ で囲む。日本語の語は除く'''
    f=lambda m: m[0] if m[1] in JPWORD else '⟦'+m[1]+'⟧'
    t=re.sub(r'(?:(?<=^)|(?<=[ （、。]))([\u4e00-\u9fff]+(?: … [\u4e00-\u9fff]+)?)(?=[ （）、。]|$)',f,t)
    return re.sub(r'(?<=⟧) | (?=⟦)','',t)
def course():
    U=[];u=None;mode=None
    for no,ln in enumerate(rd('course.txt'),1):
        ln=ln.strip()
        if not ln or ln[0]=='#': continue
        try:
            if ln.startswith('@unit'):
                a=[x.strip() for x in ln[5:].split('|')]; u=dict(id=a[0],title=a[1],goal=a[2],lines=[]); U.append(u)
            elif ln.startswith('@frame'):
                a=[x.strip() for x in ln[6:].split('|')]; u['frame']=dict(pat=a[0].replace(' ',''),jp=a[1],note=note(a[2]),fills=[])
            elif ln.startswith('@talk'): u['talk']=dict(scene=ln[5:].strip(),turns=[])
            else:
                k=ln[0]; a=[x.strip() for x in ln[1:].split('|')]
                if k=='-': u['lines'].append(dict(jp=a[0],**sentence(a[1]),note=note(a[2]) if len(a)>2 else ''))
                elif k=='+': u['frame']['fills'].append(dict(jp=a[0],**sentence(a[1])))
                elif k=='A': u['talk']['turns'].append(dict(who='A',jp=a[1],**sentence(a[0])))
                elif k=='B': u['talk']['turns'].append(dict(who='B',jp=a[0],**sentence(a[1]),alt=[sentence(x.strip()) for x in a[2].split(';') if x.strip()] if len(a)>2 else []))
                elif k=='*':
                    x=ln[1:].strip(); assert re.fullmatch(r'(?:[^⟦⟧]|⟦[\u4e00-\u9fff]+⟧)+',x),'⟦⟧ の対応か中身'
                    u['talk']['turns'][-1].setdefault('gr',[]).append(re.sub(r'(?<=⟧) (?![A-Z＋…])|(?<![A-Z＋…]) (?=⟦)','',x)) # 日本語と隣り合う所だけ詰める
                else: raise ValueError(ln)
        except Exception as e: raise SystemExit(f'course.txt:{no}: {ln}\n  {e!r}')
    for u in U:
        for t in u['talk']['turns']: assert t.get('gr'),('文法解説がない',u['id'],t['han'])
    return U
def sounds():
    mono=[];pair=[];con=[];m=None
    for ln in rd('sounds.txt'):
        ln=ln.strip()
        if not ln or ln[0]=='#': continue
        if ln[0]=='@':
            m=ln[1:].split()[0]
            if m=='contrast':
                a=[x.strip() for x in ln[9:].split('|')]; con.append(dict(id=a[0],label=a[1],how=a[2],pairs=[]))
            continue
        ws=[]
        for x in ln.split(' / '):
            f=x.split(' '); n=len(f[0]); ws.append(word(f[0],f[1:1+n],' '.join(f[1+n:])))
        if m=='contrast': assert len(ws)==2 and ws[0]['t']==ws[1]['t'],ln; con[-1]['pairs'].append(ws)
        else: (mono if m=='mono' else pair).append(ws)
    return dict(mono=mono,pair=pair,contrast=con)
if __name__=='__main__':
    from pypinyin import pinyin,Style
    from pypinyin.contrib.tone_convert import to_normal
    C=course();S=sounds()
    print('未使用の語:',[w for w in LEX if w not in USED])
    def chk(h,b,c):
        hs=re.sub('[，。！？、]','',h)
        allp=pinyin(hs,style=Style.TONE3,neutral_tone_with_five=True,v_to_u=False)
        multi=pinyin(hs,style=Style.TONE3,neutral_tone_with_five=True,heteronym=True)
        for i,(bb,cc) in enumerate(zip(b,c)):
            got=allp[i][0].replace('ü','v')
            if got!=f'{bb}{cc}':
                ok=f'{bb}{cc}' in [x.replace('ü','v') for x in multi[i]]
                D.setdefault((hs[i],f'{bb}{cc}',got,ok),set()).add(hs)
    D={}
    for u in C:
        for s in u['lines']+u['frame']['fills']+u['talk']['turns']+[a for t in u['talk']['turns'] for a in t.get('alt',[])]:
            b=[x for w in s['w'] for x in w['b']]; c=[]
            i=0
            for w in s['w']: pass
            # 辞書の声調（変調前）で比べる
            c=[t for tk in re.sub('[，。！？、]',' ',' '.join(['|'+w['h'] for w in s['w']])).split('|') for t in []]
            lex=[]
            for w in s['w']:
                cand=[e for e in LEX.values() if e['han']==w['h'] and [x for x,_ in e['syl']]==w['b']]; lex+=[t for _,t in cand[0]['syl']]
            chk(s['han'],b,lex)
    for g in S['mono']+S['pair']+[p for c in S['contrast'] for p in c['pairs']]:
        for w in g: chk(w['h'],w['b'],w['c'])
    for k,v in sorted(D.items(),key=lambda x:x[0][3]): print(k,list(v)[:3])
    ex=[s for u in C for s in u['lines']][:12]
    for s in ex: print(s['han'],'|',' '.join(w['py'] for w in s['w']),'|',[t for w in s['w'] for t in w['t']],'|',s['ph'])
    # 音素を misaki と突き合わせる
    from misaki import zh as mz
    g=mz.ZHG2P(version='1.1',en_callable=lambda x:x); nd=0;tot=0
    for u in C:
        for s in u['lines']+u['frame']['fills']+u['talk']['turns']:
            tot+=1; a=re.sub(r'[/ ]','',s['ph']); b=re.sub(r'[/ ]','',g(s['han'])[0])
            if a!=b: nd+=1; print('≠',s['han'],a,b)
    print('音素の不一致',nd,'/',tot)
