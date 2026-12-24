"""拼音まわりの共通処理: 声調符号・実際の声調（変調）・音素への変換"""
import re
FIN=sorted("a o e ai ei ao ou an en ang eng er i ia ie iao iu ian in iang ing iong u ua uo uai ui uan un uang ueng ong v ve van vn".split(),key=len,reverse=True)
INI=sorted("b p m f d t n l g k h zh ch sh r z c s j q x y w".split(),key=len,reverse=True)
ZH={"b":"ㄅ","p":"ㄆ","m":"ㄇ","f":"ㄈ","d":"ㄉ","t":"ㄊ","n":"ㄋ","l":"ㄌ","g":"ㄍ","k":"ㄎ","h":"ㄏ","j":"ㄐ","q":"ㄑ","x":"ㄒ","zh":"ㄓ","ch":"ㄔ","sh":"ㄕ","r":"ㄖ","z":"ㄗ","c":"ㄘ","s":"ㄙ","a":"ㄚ","o":"ㄛ","e":"ㄜ","ie":"ㄝ","ai":"ㄞ","ei":"ㄟ","ao":"ㄠ","ou":"ㄡ","an":"ㄢ","en":"ㄣ","ang":"ㄤ","eng":"ㄥ","er":"ㄦ","i":"ㄧ","u":"ㄨ","v":"ㄩ","ii":"ㄭ","iii":"十","ve":"月","ia":"压","ian":"言","iang":"阳","iao":"要","in":"阴","ing":"应","iong":"用","iou":"又","ong":"中","ua":"穵","uai":"外","uan":"万","uang":"王","uei":"为","uen":"文","ueng":"瓮","uo":"我","van":"元","vn":"云"}
Y={'yi':'i','ya':'ia','ye':'ie','yao':'iao','you':'iou','yan':'ian','yin':'in','yang':'iang','ying':'ing','yong':'iong','yu':'v','yue':'ve','yuan':'van','yun':'vn','wu':'u','wa':'ua','wo':'uo','wai':'uai','wei':'uei','wan':'uan','wen':'uen','wang':'uang','weng':'ueng'}
def split(b):
    """音節（声調なし、ü は v）→ (声母, 韻母の正式形)"""
    if b in Y: return '',Y[b]
    for i in INI:
        if b.startswith(i) and i not in 'yw':
            f=b[len(i):]
            if i in 'jqx' and f and f[0]=='u': f='v'+f[1:]
            if f=='i' and i in ('z','c','s'): f='ii'
            elif f=='i' and i in ('zh','ch','sh','r'): f='iii'
            f={'iu':'iou','ui':'uei','un':'uen'}.get(f,f)
            assert f in ZH,(b,f); return i,f
    assert b in ZH,b; return '',b
def phon(b,t):
    i,f=split(b); return (ZH[i] if i else '')+ZH[f]+str(t)
MARK={'a':'āáǎà','e':'ēéěè','i':'īíǐì','o':'ōóǒò','u':'ūúǔù','v':'ǖǘǚǜ'}
def mark(b,t):
    s=b
    if t in(1,2,3,4):
        p=s.find('a'); 
        if p<0:p=s.find('e')
        if p<0:p=s.find('o')
        if p<0:p=max(s.rfind(c) for c in 'iuv')
        s=s[:p]+MARK[s[p]][t-1]+s[p+1:]
    return s.replace('v','ü')
def syl(s):
    m=re.fullmatch(r'([a-z]+)([1-5])',s); assert m,s; split(m[1]); return m[1],int(m[2])
def sandhi(chars,syls,breaks):
    """chars: 漢字列, syls: [(base,tone)], breaks: 句読点の直前で切れる位置の集合（その番号の音節の後ろ）
    戻り値: (表示用の声調, 実際に出す声調)"""
    n=len(syls); show=[t for _,t in syls]
    for i,c in enumerate(chars):
        nx=None if i+1>=n or i in breaks else syls[i+1][1]
        if nx==5 and chars[i+1]=='个': nx=4
        if c=='不' and show[i]==4 and nx==4: show[i]=2
        if c=='一' and show[i]==1 and nx is not None:
            if i and chars[i-1] in '十第三二': continue
            show[i]=2 if nx==4 else 4 if nx in(1,2,3) else 1
    real=list(show)
    for i in range(n-1):
        if show[i]==3 and show[i+1]==3 and i not in breaks: real[i]=2
    return show,real
