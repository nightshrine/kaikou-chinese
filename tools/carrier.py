"""単語は単独で合成すると声調が崩れるので、「他说＿＿…」の中で言わせて切り出す。
4 声で終わる語は、後ろに 3 声を置かないと下がりきらない"""
P='ㄊㄚ1/ㄕ我1/'; Q='/ㄓㄜ4ㄍㄜ5/ㄘㄭ2.'; Q4='/ㄌ阳3ㄘㄭ4.'
def carry(w,v,out):
    x=w['ph'][:-1]; q=Q4 if w['t'][-1]==4 else Q
    return dict(out=out,ph=P+x+q,voice=v,cut=[len(P),len(P)+len(x)])
