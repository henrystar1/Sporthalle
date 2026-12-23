import numpy as np, json
import os
D=os.environ.get('MAKEHUMAN_DATA','makehuman/makehuman/data/')   # Datenordner aus github.com/makehumancommunity/makehuman
def load_obj():
    v=[];vt=[];f=[];ft=[];grp=[];g=None;names=[]
    for l in open(D+'3dobjs/base.obj'):
        p=l.split()
        if not p: continue
        if p[0]=='v': v.append([float(x) for x in p[1:4]])
        elif p[0]=='vt': vt.append([float(x) for x in p[1:3]])
        elif p[0]=='g': g=p[1]
        elif p[0]=='f':
            q=[x.split('/') for x in p[1:]]; f.append([int(x[0])-1 for x in q]); ft.append([int(x[1])-1 for x in q]); grp.append(g)
    return np.array(v),np.array(vt),f,ft,grp
def target(name,n):
    d=np.zeros((n,3))
    for l in open(D+'targets/'+name+'.target'):
        if l.startswith('#') or not l.strip(): continue
        p=l.split(); d[int(p[0])]=[float(x) for x in p[1:4]]
    return d
V0,VT,F,FT,G=load_obj()
def shape(sex,race,muscle=.5,extra=()):
    n=len(V0); v=V0.copy()
    for r,w in race.items(): v+=w*target(f'macrodetails/{r}-{sex}-young',n)
    v+=(1-muscle)*target(f'macrodetails/universal-{sex}-young-averagemuscle-averageweight',n)
    v+=muscle*target(f'macrodetails/universal-{sex}-young-maxmuscle-averageweight',n)
    for t,w in extra: v+=w*target(t,n)
    return v
R=json.load(open(D+'rigs/default.mhskel')); W=json.load(open(D+'rigs/default_weights.mhw'))['weights']
def joint(v,name): return v[R['joints'][name]].mean(0)
