"""Erzeugt assets/human.bin + human-face.png: Figuren (6 Körperformen) mit Kleidung, Haaren und Skelettgewichten aus dem CC0-Grundmodell von MakeHuman."""
from mhlib import *
import sys, struct, os
from collections import defaultdict
OUT=sys.argv[1]
extraM=[('macrodetails/proportions/male-young-averagemuscle-averageweight-idealproportions',.5)]
extraF=[('macrodetails/proportions/female-young-averagemuscle-averageweight-idealproportions',.5)]
S=[('male',{'caucasian':1},.22),('male',{'african':1},.28),('male',{'asian':1},.18),('female',{'caucasian':1},.2),('female',{'african':1},.25),('female',{'asian':1},.15)]
shapes=[]
for sex,race,m in S:
    v=shape(sex,race,m,extraM if sex=='male' else extraF)
    bi=np.unique(np.concatenate([f for f,g in zip(F,G) if g=='body'])); v=v.copy(); y0=v[bi,1].min(); h=v[bi,1].max()-y0
    v[:,1]-=y0; k=(1.79 if sex=='male' else 1.70)/h; v*=k; v[:,0]*=-1; v[:,2]*=-1; v[:,1]+=.022       # Sohle
    shapes.append(v)
SH=np.array(shapes); NS=len(SH); A=SH.mean(0); N=len(A)
J=lambda n:np.array([s[R['joints'][n]].mean(0) for s in SH])
# ------------------------------------------------ Knochen
BN=['pelvis','spine1','spine2','chest','neck','head']+[b+s for s in 'LR' for b in ['clav','sh','uarm','farm','farm2','hand','f1','f2','th1','th2','thigh','shin','foot','toe']]
BI={b:i for i,b in enumerate(BN)}
def bonemap(b):
    s=b[-1] if b.endswith(('.L','.R')) else ''; c=b[:-2] if s else b
    if c in('root','pelvis','spine05'): return 'pelvis'
    if c in('spine04','spine03'): return 'spine1'
    if c in('spine02','breast'): return 'spine2'
    if c=='spine01': return 'chest'
    if c.startswith('neck'): return 'neck'
    m={'clavicle':'clav','shoulder01':'sh','upperarm01':'uarm','upperarm02':'uarm','lowerarm01':'farm','lowerarm02':'farm2','wrist':'hand','upperleg01':'thigh','upperleg02':'thigh','lowerleg01':'shin','lowerleg02':'shin','foot':'foot'}
    if c in m: return m[c]+s
    if c.startswith('metacarpal'): return 'hand'+s
    if c.startswith('toe'): return 'toe'+s
    if c.startswith('finger1-'): return ('th1' if c.endswith('1') else 'th2')+s
    if c.startswith('finger'): return ('f1' if c.endswith('1') else 'f2')+s
    return 'head'
WT=np.zeros((N,len(BN)))
for b,l in W.items():
    if b.startswith('toe'): pass
    k=BI[bonemap(b)]
    for i,w in l: WT[int(i),k]+=w
WT/=np.maximum(WT.sum(1,keepdims=True),1e-9)
hipm=(J('upperleg01.L____head')+J('upperleg01.R____head'))/2
JP={'pelvis':hipm,'spine1':J('spine04____head'),'spine2':J('spine02____head'),'chest':J('spine01____head'),'neck':J('neck01____head'),'head':J('head____head'),'headtop':J('head____tail')}
for s in 'LR':
    for a,b in [('clav','clavicle'),('sh','upperarm01'),('uarm','upperarm01'),('farm','lowerarm01'),('farm2','lowerarm02'),('hand','wrist'),('f1','finger3-1'),('f2','finger3-2'),('th1','finger1-1'),('th2','finger1-2'),('thigh','upperleg01'),('shin','lowerleg01'),('foot','foot'),('toe','toe2-1')]: JP[a+s]=J(f'{b}.{s}____head')
    JP['tip'+s]=J(f'finger3-3.{s}____tail'); JP['eye'+s]=J(f'eye.{s}____head'); JP['i1'+s]=J(f'finger2-1.{s}____head'); JP['p1'+s]=J(f'finger5-1.{s}____head')
Jm={k:v.mean(0) for k,v in JP.items()}
# ------------------------------------------------ Dreiecke des Körpers
tri=[]
for f,g in zip(F,G):
    if g=='body':
        tri.append([f[0],f[1],f[2]]); 
        if len(f)==4: tri.append([f[0],f[2],f[3]])
tri=np.array(tri)
dom=WT.argmax(1)
def grpw(names): return WT[:,[BI[n] for n in names]].sum(1)
armw=grpw([b+s for s in 'LR' for b in ['uarm','farm','farm2','hand','f1','f2','th1','th2']]); legw=grpw([b+s for s in 'LR' for b in ['thigh','shin','foot','toe']]); headw=grpw(['head'])
def along(a,b,P=A): d=Jm[b]-Jm[a]; return (P-Jm[a])@d/(d@d)
side=np.where(A[:,0]<0,0,1)  # L liegt bei -x
tarm=np.where(A[:,0]<0,along('uarmL','farmL'),along('uarmR','farmR')); tth=np.where(A[:,0]<0,along('thighL','shinL'),along('thighR','shinR')); tsh=np.where(A[:,0]<0,along('shinL','footL'),along('shinR','footR'))
lowarm=grpw([b+s for s in 'LR' for b in ['farm','farm2','hand','f1','f2','th1','th2']])
isarm=(armw>.5); tA=np.where(isarm,tarm,np.where(lowarm>.3,2,-1.)); tA=np.where(isarm|(tarm>.3)&(np.abs(A[:,0])>abs(Jm['uarmL'][0])+.02),np.maximum(tarm,-1),-1.)
# Schnitt an einer Isolinie: neue Punkte = Mischung zweier Grundpunkte (gilt für alle Formen)
class Sub:
    def __init__(s,T): s.T=[tuple((int(i),int(i),0.) for i in t) for t in T]
    def clip(s,f,c,keep):      # behält f>c (keep=1) oder f<c (keep=-1)
        out=[]
        val=lambda p:(f[p[0]]*(1-p[2])+f[p[1]]*p[2]-c)*keep
        for t in s.T:
            v=[val(p) for p in t]; ins=[x>=0 for x in v]
            if all(ins): out.append(t); continue
            if not any(ins): continue
            poly=[]
            for k in range(3):
                p,q=t[k],t[(k+1)%3]; a,b=v[k],v[(k+1)%3]
                if a>=0: poly.append(p)
                if (a>=0)!=(b>=0):
                    if p[2]==0 and q[2]==0:
                        if p[0]<q[0]: poly.append((p[0],q[0],a/(a-b)))
                        else: poly.append((q[0],p[0],b/(b-a)))
                    else: poly.append(p if abs(a)<abs(b) else q)
            for k in range(1,len(poly)-1): out.append((poly[0],poly[k],poly[k+1]))
        s.T=out; return s
    def done(s):
        idx={};V=[];T=[]
        for t in s.T:
            r=[]
            for p in t:
                k=(p[0],p[1],round(p[2],4))
                if k not in idx: idx[k]=len(V); V.append(p)
                r.append(idx[k])
            if len(set(r))==3: T.append(r)
        s.V=V; s.T=np.array(T); s.i=np.array([p[0] for p in V]); s.j=np.array([p[1] for p in V]); s.t=np.array([p[2] for p in V]); return s
    def mix(s,X): return X[...,s.i,:]*(1-s.t)[:,None]+X[...,s.j,:]*s.t[:,None]
    def mix1(s,X): return X[s.i]*(1-s.t)+X[s.j]*s.t
def normals(P,T):
    n=np.zeros_like(P); fn=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]])
    for k in range(3): np.add.at(n,T[:,k],fn)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
BNn=np.array([normals(s,tri) for s in SH])
def neigh(T,n):
    e=np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]); k=np.sort(e,1); u,c=np.unique(k,axis=0,return_counts=True); bd=u[c==1]
    nb=[[] for _ in range(n)]; B=np.zeros(n,bool); B[bd.ravel()]=True
    for a,b in u:
        if B[a] and B[b] and not ((bd==[a,b]).all(1).any()): 
            continue
        if not B[a]: nb[a].append(b)
        elif B[b]: nb[a].append(b)
        if not B[b]: nb[b].append(a)
        elif B[a]: nb[b].append(a)
    I=np.repeat(np.arange(n),[max(1,len(x)) for x in nb]); K=np.array([y for i,x in enumerate(nb) for y in (x or [i])]); C=np.bincount(I,minlength=n)
    return I,K,C,B
def smooth(P,nbh,it,lam=.5):
    I,K,C,B=nbh; P=P.copy()
    for _ in range(it):
        q=np.zeros_like(P); np.add.at(q,I,P[K]); P+=lam*(q/C[:,None]-P)
    return P
parts={}
def add(name,P,T,Wt,uv,col=None,smoothN=None):   # P: (NS,n,3)
    nn=np.array([normals(p,T) for p in P]) if smoothN is None else smoothN
    parts[name]=dict(P=P,T=T,W=Wt,uv=uv,N=nn,col=col)
# ------------------------------------------------ Kopf + Hals (Zylinderprojektion mit mehr Auflösung im Gesicht)
collar=Jm['neck'][1]-.028
nr=np.hypot(A[:,0],(A[:,2]-Jm['neck'][2])*1.0+.004); cyc=nr+(Jm['neck'][1]+.012-A[:,1])*.9+np.clip(-(A[:,2]-Jm['neck'][2]),0,.1)*-.12; collar=.080   # wächst nach außen und unten; Rundhals-Ausschnitt
hc=np.array([0,0,Jm['head'][2]+.0]); 
def az(P): return np.arctan2(P[:,0]-hc[0],-(P[:,2]-hc[2]))
def fu(a): x=a/np.pi; return .5+.5*np.tanh(1.6*x)/np.tanh(1.6)
VY0,VY1=Jm['neck'][1]-.06,A[np.unique(tri),1].max()+.005
notarm=(grpw(['neck','head'])>.02)
HM=Sub(tri[(A[tri,1]>Jm['chest'][1]).all(1)&(armw[tri]<.3).all(1)]).clip(cyc,collar+.022,-1).done()
def headuv(P): return np.stack([fu(az(P)),(P[:,1]-VY0)/(VY1-VY0)],1)
def split_seam(uv,T):
    uv=list(map(list,uv)); src=list(range(len(uv))); T=T.copy(); m={}
    for t in T:
        u=[uv[k][0] for k in t]
        if max(u)-min(u)>.5:
            for k in range(3):
                if uv[t[k]][0]<.5:
                    if t[k] not in m: m[t[k]]=len(uv); uv.append([uv[t[k]][0]+1,uv[t[k]][1]]); src.append(src[t[k]])
                    t[k]=m[t[k]]
    return np.array(uv),T,np.array(src)
hp=HM.mix(SH); huv=headuv(HM.mix(A)); huv,ht,hs=split_seam(huv,HM.T)
add('head',hp[:,hs],ht,HM.mix(WT)[hs],huv,smoothN=HM.mix(BNn)[:,hs])
# ------------------------------------------------ Arme/Beine (Haut), mit Rötung an Gelenken als Vertexfarbe
def limbcol(P):
    r=np.zeros(len(P))
    for j,rad,k in [('farm',.045,.5),('shin',.06,.45),('f1',.022,.7),('f2',.014,.7),('tip',.012,.9),('th2',.014,.6),('i1',.014,.6),('p1',.014,.6)]:
        for s in 'LR': r=np.maximum(r,k*np.exp(-((P-Jm[j+s])**2).sum(1)/(2*rad**2)))
    return r
SLEEVE,SHORT,SOCK=.66,.76,.52
armT=tri[(tarm[tri]>.2).all(1)&(armw[tri]>.45).all(1)]; AM=Sub(armT).clip(tarm,SLEEVE-.16,1).done()
isleg=legw>.45
legT=tri[isleg[tri].all(1)]; LM=Sub(legT).clip(tth,SHORT-.14,1).clip(tsh,SOCK+.03,-1).done()
for nm,M in (('arms',AM),('legs',LM)): P=M.mix(A); add(nm,M.mix(SH),M.T,M.mix(WT),np.zeros((len(M.i),2)),col=limbcol(P),smoothN=M.mix(BNn))
# ------------------------------------------------ Socken
SM=Sub(legT).clip(tsh,SOCK,1).clip(A[:,1],.075,1).done(); sp=SM.mix(SH)+SM.mix(BNn)*.0035
b=np.clip((SOCK+.07-SM.mix1(tsh))/.07,0,1); sp=sp+SM.mix(BNn)*(.0025*(b>0.02))[None,:,None]
add('socks',sp,SM.T,SM.mix(WT),np.stack([SM.mix1(tsh)*0,SM.mix1(tsh)],1))
# ------------------------------------------------ Trikot
hem=Jm['pelvis'][1]-.015
torsoT=tri[((headw[tri]<.5).all(1))&((lowarm[tri]<.5).all(1))]
sl=np.where(armw>.3,tarm,-1.)
TM=Sub(torsoT).clip(cyc,collar,1).clip(sl,SLEEVE,-1).clip(np.where(armw>.3,9,A[:,1]),hem,1).done()
# Teile unterhalb (Beinansatz) sind durch den Saum weg; größte Zusammenhangskomponente behalten
def biggest(M):
    p=list(range(len(M.i)))
    def fd(a):
        while p[a]!=a: p[a]=p[p[a]]; a=p[a]
        return a
    for t in M.T:
        a=fd(t[0]); p[fd(t[1])]=a; p[fd(t[2])]=a
    r=np.array([fd(i) for i in range(len(p))]); k=np.bincount(r).argmax(); T=M.T[r[M.T[:,0]]==k]; u,inv=np.unique(T,return_inverse=True); M.T=inv.reshape(-1,3); M.i,M.j,M.t=M.i[u],M.j[u],M.t[u]
NS_=lambda N_,nbh:np.array([(lambda q:q/np.linalg.norm(q,axis=1,keepdims=True))(smooth(x,nbh,2,.6)) for x in N_])
biggest(TM); nb=neigh(TM.T,len(TM.i)); Pm=TM.mix(A); ta=TM.mix1(sl); aw=TM.mix1(armw); Wt=TM.mix(WT)
def cloth(M,nb,it,mn,extra):
    out=[]; mn=np.broadcast_to(np.asarray(mn,float),(len(M.i),))
    for k in range(NS):
        o=M.mix(SH[k]); n=M.mix(BNn[k]); n/=np.linalg.norm(n,axis=1,keepdims=True); q=smooth(o,nb,it)
        for _ in range(5):
            d=((q-o)*n).sum(1); q+=n*np.maximum(0,mn-d)[:,None]; q=smooth(q,nb,2,.4)
        d=((q-o)*n).sum(1); q+=n*np.maximum(0,mn-d)[:,None]
        out.append(extra(q,k))
    return np.array(out)
def drape(q,k):
    cy=JP['chest'][k][1]+.02; c=JP['spine2'][k]*0; cz=JP['spine2'][k][2]*.5+JP['chest'][k][2]*.5; male=k<3
    tor=np.clip(1-aw*2,0,1); a=np.arctan2(q[:,0],-(q[:,2]-cz)); r=np.hypot(q[:,0],q[:,2]-cz); bins=((a+np.pi)/(2*np.pi)*36).astype(int)%36; rc=np.zeros(36)
    band=(np.abs(q[:,1]-cy+.03)<.05)&(aw<.2)
    for i in range(36):
        m=band&((np.abs((bins-i+18)%36-18))<=1); rc[i]=r[m].max() if m.any() else .1
    rc=(rc+np.roll(rc,1)+np.roll(rc,-1))/3; x=(a+np.pi)/(2*np.pi)*36-.5; i0=np.floor(x).astype(int); fr=x-i0; R0=rc[i0%36]*(1-fr)+rc[(i0+1)%36]*fr
    below=np.clip((cy-q[:,1])/.12,0,1); dn=np.clip((cy-q[:,1])/(cy-hem),0,1)
    want=R0*(1-(.15 if male else .24)*np.sin(np.pi*np.clip(dn,0,1)*.8))+.006*dn
    f=.004*np.sin(a*9+dn*5+1)*dn+.005*np.sin(a*5-dn*9)*dn                                   # Falten
    r2=np.maximum(r+.006*dn,want*below)+f*tor; s=1+(r2/np.maximum(r,1e-4)-1)*tor; q=q.copy(); q[:,0]*=s; q[:,2]=cz+(q[:,2]-cz)*s
    # Ärmel werden nach außen weiter
    for s_,sg in (('L',-1),('R',1)):
        m=(aw>.3)&(Pm[:,0]*sg>0); j=JP['uarm'+s_][k]; d=JP['farm'+s_][k]-j; L=d@d; t=((q-j)@d)/L; ax=j+t[:,None]*d; rr=q-ax; g=1+np.clip(t,0,1)*.30*np.clip(aw*2-.6,0,1); q[m]=(ax+rr*g[:,None])[m]
    return q
def even(Q,B,sel,fn):
    for k in range(NS): Q[k]=fn(Q[k],k,B&sel)
    return Q
def alongcut(a,b,tc):
    def f(q,k,m):
        j=JP[a][k]; d=JP[b][k]-j; q=q.copy(); t=(q[m]-j)@d/(d@d); q[m]-=(t-tc)[:,None]*d; return q
    return f
def ycut(y):
    def f(q,k,m): q=q.copy(); q[m,1]=y; return q
    return f
def drape2(q,k):
    q=drape(q,k); q2=smooth(q,nb,3,.5); w=np.clip(1-aw*1.5,0,1)[:,None]*np.clip((Jm['chest'][1]+.16-Pm[:,1])/.05,0,1)[:,None]; return q*(1-w)+q2*w
Pt=cloth(TM,nb,18,.007+.013*np.clip((hem+.17-Pm[:,1])/.13,0,1)*(aw<.3),drape2); Bt=nb[3]
Pt=even(Pt,Bt,(aw>.4)&(Pm[:,0]<0),alongcut('uarmL','farmL',SLEEVE)); Pt=even(Pt,Bt,(aw>.4)&(Pm[:,0]>0),alongcut('uarmR','farmR',SLEEVE)); Pt=even(Pt,Bt,Pm[:,1]<hem+.02,ycut(hem))
# UV: vorn/hinten/Ärmel im Kleidungs-Atlas (Bereiche wie js/kit.js)
RG={'front':(0,0,384,512),'back':(384,0,384,512),'armL':(768,0,256,256),'armR':(768,256,256,256),'pantsF':(0,512,384,256),'pantsB':(384,512,384,256),'legL':(768,512,256,256),'legR':(768,768,256,256)}
def reg(r,u,v): r=RG[r]; u=np.clip(u,.012,.988); v=np.clip(v,.012,.988); return np.stack([(r[0]+u*r[2])/1024,1-(r[1]+v*r[3])/1024],-1)
def uvsplit(P,T,kind,fn):
    """kind je Dreieck, fn(kind,punkte)->uv; Punkte an Bereichsgrenzen werden verdoppelt"""
    idx={};src=[];uv=[];T2=[]
    for t,k in zip(T,kind):
        q=fn(k,P[t],t); r=[]
        for a,b in zip(t,q):
            key=(int(a),k,round(float(b[0]),4))
            if key not in idx: idx[key]=len(src); src.append(int(a)); uv.append(b)
            r.append(idx[key])
        T2.append(r)
    return np.array(uv),np.array(T2),np.array(src)
Pav=Pt.mean(0); nrm=normals(Pav,TM.T); ctr=Pav[TM.T].mean(1); fnv=np.cross(Pav[TM.T[:,1]]-Pav[TM.T[:,0]],Pav[TM.T[:,2]]-Pav[TM.T[:,0]])
top=Jm['neck'][1]+.01; hw=.235
ka=np.where((aw[TM.T].mean(1)>.62),np.where(ctr[:,0]<0,'armL','armR'),np.where(fnv[:,2]<0,'front','back'))
def limbframe(a,b):
    d=Jm[b]-Jm[a]; d=d/np.linalg.norm(d); z=np.array([0,0,1.]); x=np.cross(d,z); x/=np.linalg.norm(x); return Jm[a],d,x,np.cross(x,d),np.linalg.norm(Jm[b]-Jm[a])
def cyl(P,a,b,t0,t1,flip=1):
    o,d,x,z,L=limbframe(a,b); q=P-o; ang=np.arctan2(q@x,q@z)/(2*np.pi)+.5
    if ang.max()-ang.min()>.5: ang=np.where(ang<.5,ang+1,ang)
    if ang.mean()>1: ang=ang-1
    return ang,((q@d)/L-t0)/(t1-t0)
def fuv(k,P,t):
    if k=='front': return reg(k,(-P[:,0]+hw)/(2*hw)*0+(P[:,0]*-1*-1+hw)/(2*hw) if False else (-P[:,0]+hw)/(2*hw),(top-P[:,1])/(top-hem))
    if k=='back': return reg(k,(P[:,0]+hw)/(2*hw),(top-P[:,1])/(top-hem))
    s=k[-1]; u,v=cyl(P,'uarm'+s,'farm'+s,-.12,SLEEVE); return reg(k,u,v)
uv,T2,src=uvsplit(Pav,TM.T,ka,fuv); NN=NS_([normals(p,TM.T) for p in Pt],nb)
# Rand als schmaler Umschlag nach innen, damit der Stoff Dicke hat
def rim(P,Nn,T,depth):
    e=np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]); k=np.sort(e,1); u,inv,c=np.unique(k,axis=0,return_inverse=True,return_counts=True); return e[c[inv.ravel()]==1]
def addrim(P,Nn,T,uv,Wt,base,inset=.006,back=.012,baseT=None):
    # Randkanten in der ungeteilten Topologie finden
    bT=base[T]; e=np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]); eb=np.concatenate([bT[:,[0,1]],bT[:,[1,2]],bT[:,[2,0]]]); k=np.sort(eb,1); u,inv,c=np.unique(k,axis=0,return_inverse=True,return_counts=True); B=e[c[inv.ravel()]==1]
    vs=np.unique(B); n0=P.shape[1]; m={int(a):n0+i for i,a in enumerate(vs)}
    P2=np.concatenate([P,P[:,vs]-Nn[:,vs]*inset],1); N2=np.concatenate([Nn,-Nn[:,vs]*.3],1); T3=[T]
    q=np.array([[a,m[int(b)],b] for a,b in B]+[[a,m[int(a)],m[int(b)]] for a,b in B]); return P2,N2/np.linalg.norm(N2,axis=2,keepdims=True),np.concatenate([T,q]),np.concatenate([uv,uv[vs]]),np.concatenate([Wt,Wt[vs]])
P2,N2,T3,uv2,W2=addrim(Pt[:,src],NN[:,src],T2,uv,Wt[src],src)
add('shirt',P2,T3,W2,uv2,smoothN=N2)
# ------------------------------------------------ Hose
waist=Jm['pelvis'][1]+.085
tleg=np.where(legw>.25,tth,-1.)
PT=tri[(A[tri,1]>.3).all(1)&(armw[tri]<.2).all(1)&(headw[tri]<.1).all(1)]
PM=Sub(PT).clip(A[:,1],waist,-1).clip(tth,SHORT,-1).done(); biggest(PM); nbp=neigh(PM.T,len(PM.i)); PmP=PM.mix(A); tt=PM.mix1(tth); lw=PM.mix1(legw)
def loose(q,k):
    q=q.copy()
    for s_,sg in (('L',-1),('R',1)):
        j=JP['thigh'+s_][k]; d=JP['shin'+s_][k]-j; L=d@d; t=((q-j)@d)/L; ax=j+t[:,None]*d; rr=q-ax; r=np.linalg.norm(rr,axis=1); a=np.arctan2(rr[:,0]*sg,-rr[:,2])
        g=np.clip((t-.12)/.5,0,1); m=PmP[:,0]*sg>0; inner=np.clip(1-(q[:,0]*sg)/.02,0,1)
        dr=g*(.021+.005*np.sin(a*6+t*4))*(1-.6*inner); q[m]=(q+rr/np.maximum(r,1e-4)[:,None]*dr[:,None])[m]
        x=q[:,0]*sg; q[m,0]=np.where(x[m]<.0035,.0035*np.clip((tt[m]-.30)*4,0,1),x[m])*sg
    return q
Pp=cloth(PM,nbp,18,np.where(PmP[:,1]>hem-.01,.002,.0065),loose); Bp=nbp[3]
Pp=even(Pp,Bp,(PmP[:,1]<waist-.05)&(PmP[:,0]<0),alongcut('thighL','shinL',SHORT)); Pp=even(Pp,Bp,(PmP[:,1]<waist-.05)&(PmP[:,0]>0),alongcut('thighR','shinR',SHORT)); Pav=Pp.mean(0); ctr=Pav[PM.T].mean(1); fnv=np.cross(Pav[PM.T[:,1]]-Pav[PM.T[:,0]],Pav[PM.T[:,2]]-Pav[PM.T[:,0]])
kp=np.where(tt[PM.T].mean(1)>.16,np.where(ctr[:,0]<0,'legL','legR'),np.where(fnv[:,2]<0,'pantsF','pantsB')); hy=Jm['pelvis'][1]-.085; hwp=.2
def fuvp(k,P,t):
    if k=='pantsF': return reg(k,(-P[:,0]+hwp)/(2*hwp),(waist-P[:,1])/(waist-hy))
    if k=='pantsB': return reg(k,(P[:,0]+hwp)/(2*hwp),(waist-P[:,1])/(waist-hy))
    s=k[-1]; u,v=cyl(P,'thigh'+s,'shin'+s,0,SHORT); return reg(k,u,v)
uv,T2,src=uvsplit(Pav,PM.T,kp,fuvp); NN=NS_([normals(p,PM.T) for p in Pp],nbp); Wp=PM.mix(WT)
P2,N2,T3,uv2,W2=addrim(Pp[:,src],NN[:,src],T2,uv,Wp[src],src); add('shorts',P2,T3,W2,uv2,smoothN=N2)
# ------------------------------------------------ Schuhe: Querschnitte entlang des Fußes
def shoe(k,s):
    sg=-1 if s=='L' else 1; ank=JP['foot'+s][k]; m=(grpw(['foot'+s,'toe'+s])>.5); P=SH[k][np.unique(tri)][m[np.unique(tri)]]; P=P[P[:,1]<.11]
    toe=P[P[:,2]<np.quantile(P[:,2],.15)].mean(0); heel=P[P[:,2]>np.quantile(P[:,2],.9)].mean(0); d=toe-heel; d[1]=0; d/=np.linalg.norm(d); x=np.array([-d[2],0,d[0]])*1.; 
    q=(P-heel)@d; lat=(P-heel)@x; z0,z1=q.min()-.012,q.max()+.014; n,mr=34,30; rows=[];kind=[];wts=[]
    for i in range(n):
        u=i/(n-1); e=.5-.5*np.cos(np.pi*u); zc=z0+(z1-z0)*e; sel=np.abs(q-np.clip(zc,z0+.03,z1-.03))<.018; c=(lat[sel].max()+lat[sel].min())/2; w=(lat[sel].max()-lat[sel].min())/2+.007; hgt=P[sel,1].max()+.008
        endt=np.sqrt(max(0,1-((.10-e)/.10)**2)) if e<.10 else (np.sqrt(max(0,1-((e-.80)/.20)**2.2)) if e>.80 else 1); w=max(w*endt,.002)
        th=np.interp(e,[0,.05,.3,.45,.62,.8,.93,1],[.088,.104,.100,.088,.070,.056,.043,.022]); hgt=min(max(th,.02),max(hgt,th)) if e>.3 else th
        spring=.012*max(0,(e-.72)/.28)**2
        ring=[]
        for j in range(mr):
            a=2*np.pi*j/mr-np.pi/2; cs,sn=np.cos(a),np.sin(a)
            if sn<-.55: y=0.; lx=w*1.03*np.sign(cs)*min(1,abs(cs)/.835) ; kd=1
            elif sn<-.12: y=.026*(sn+.55)/.43; lx=w*1.05*np.sign(cs); kd=1
            else:
                v=(sn+.12)/1.12; y=.026+(hgt-.026)*np.sin(v*np.pi/2)**.85; lx=w*np.sign(cs)*np.sqrt(max(0,1-v**2.6)); kd=0
                if abs(lx)<w*.34 and .36<e<.72 and int((e-.36)/.03)%2==0: kd=2          # Schnürung/Zunge
                elif .26<e<.60 and .10<v<.80 and abs((e-.30)/.30-(v-.12)/.60)<.17: kd=3   # Streifen
            pt=heel+d*zc+x*(c+lx); pt=np.array([pt[0],y+spring*(1 if y<.03 else 1),pt[2]]); ring.append(pt); kind.append(kd); wts.append(np.clip((e-.62)/.16,0,1))
        rows.append(ring)
    V=np.array(rows).reshape(-1,3); T=[]
    for i in range(n-1):
        for j in range(mr): a=i*mr+j; b=i*mr+(j+1)%mr; T+=[[a,b,a+mr],[b,b+mr,a+mr]]
    for r0,fl in ((0,1),(n-1,0)):
        for j in range(1,mr-1): T.append([r0*mr,r0*mr+j,r0*mr+j+1][::-1] if fl else [r0*mr,r0*mr+j,r0*mr+j+1])
    T=np.array(T); nn=normals(V,T); 
    if (nn[(n//2)*mr+mr//4]@np.array([0,1,0]))<0: T=T[:,::-1]
    return V,T,np.array(kind),np.array(wts)
PS=[];Ws=[];Ts=[];Ks=[];o=0
for s in 'LR':
    r=[shoe(k,s) for k in range(NS)]; PS.append(np.array([x[0] for x in r])); w=np.zeros((len(r[0][0]),len(BN))); w[:,BI['toe'+s]]=r[0][3]; w[:,BI['foot'+s]]=1-r[0][3]; Ws.append(w); Ts.append(r[0][1]+o); Ks.append(r[0][2]); o+=len(w)
Psh=np.concatenate(PS,1); Tsh=np.concatenate(Ts); Wsh=np.concatenate(Ws); K=np.concatenate(Ks); Nsh=np.array([normals(p,Tsh) for p in Psh])
n_,m_=34,30; suv=[];src=[];T2=[]
for q in range(2):
    base=len(src)
    for i in range(n_):
        for j in range(m_+1): src.append(q*n_*m_+i*m_+j%m_); suv.append([.5-.5*np.cos(np.pi*i/(n_-1)),j/m_])
per=len(Tsh)//2
for q in range(2):
    o0=q*n_*m_; o1=q*n_*(m_+1)
    for t in Tsh[q*per:(q+1)*per]-o0:
        jj=t%m_; ii=t//m_; w=jj.max()-jj.min()>m_/2 and len(set(ii))>1; T2.append([o1+i*(m_+1)+(j+m_ if (w and j<m_/2) else j) for i,j in zip(ii,jj)])
src=np.array(src); add('shoes',Psh[:,src],np.array(T2),Wsh[src],np.array(suv),smoothN=Nsh[:,src])
# ------------------------------------------------ Kopfhaut für Haare: Haaransatz als Dichte
crown=np.array([0,.80,.60]); crown/=np.linalg.norm(crown); hcen=Jm['head']+np.array([0,.065,.012])
top_=VY1-.005; eyey=Jm['eyeL'][1]
def scalp(P):
    a=np.abs(az(P)); y=P[:,1]-eyey                                   # Höhe der Haarlinie über den Augen je Winkel
    line=np.interp(a,[0,.45,.75,.95,1.12,1.25,1.42,1.55,1.72,1.9,2.1,2.5,3.2],[.068,.066,.058,.040,.030,-.012,-.022,.034,.036,.005,-.045,-.075,-.082]); return y-line
sc=scalp(A); earm=np.zeros(N,bool)
for l in ('l','r'):
    for t in ('ear-scale-incr','ear-trans-up'):
        try: m_=np.linalg.norm(target(f'ears/{l}-{t}',N),axis=1); earm|=m_>.55*m_.max()
        except Exception as e: print(e)
front=headw>.6; HS=tri[(front[tri]).all(1)&~(earm[tri].all(1))]
CM=Sub(HS).clip(sc,-.004,1).done(); biggest(CM); cp=CM.mix(SH); cA=CM.mix(A); nbc=neigh(CM.T,len(CM.i)); cn=np.array([normals(smooth(p,nbc,3),CM.T) for p in cp])
def azeq(P):
    d=P-hcen; d/=np.linalg.norm(d,axis=1,keepdims=True); x=np.array([1,0,0]); y=np.cross(crown,x); th=np.arccos(np.clip(d@crown,-1,1)); r=np.hypot(d@x,d@y)+1e-9; return np.stack([d@x/r*th,d@y/r*th],1)/ (2*np.pi)+.5
print('Ohr az',np.abs(az(A[earm])).min(),np.abs(az(A[earm])).max(),'y',(A[earm][:,1]-Jm['eyeL'][1]).min(),(A[earm][:,1]-Jm['eyeL'][1]).max()); dens=np.clip(CM.mix1(sc)/.020,0,1); a=np.abs(az(cA)); y=cA[:,1]-eyey; topk=np.clip((y-.045)/.05,0,1); frontk=np.clip(1-a/1.2,0,1)*topk; backk=np.clip((a-1.5)/1,0,1)
dirn=lambda v:v/np.maximum(np.linalg.norm(v,axis=1,keepdims=True),1e-6)
nA=cn.mean(0); tang=lambda v:dirn(v-(v*nA).sum(1,keepdims=True)*nA); one=np.ones(len(cA)); fromcrown=tang(cA-(hcen+crown*.13)); down=tang(np.tile([0,-1.,.12],(len(cA),1))); back=tang(np.tile([0,.05,1.],(len(cA),1))); sidew=np.sign(cA[:,0]+.02)
part=tang(np.stack([sidew*1.,-.35*one,-.15*one],1))
ST=[]
ST.append((.010+.022*topk+.006*frontk, dirn(fromcrown*.8+np.array([.35,0,-.1])*topk[:,None]),.75))                        # 0 kurz
ST.append((.0045+.002*topk, fromcrown,.25))                                                                              # 1 sehr kurz
ST.append((.007+0*topk, fromcrown,.8))       # 2 halblang
ST.append((.007+.030*topk+.022*frontk, dirn(back*(.9*topk+.1)[:,None]+down*(1-topk)[:,None]*.8+np.array([.12,.35,0])*frontk[:,None]),.62)) # 3 Tolle
pt=np.array([0,Jm['head'][1]+.115,Jm['head'][2]+.125]); ST.append((.016+.012*topk, tang(np.tile(pt,(len(cA),1))-cA),.9))   # 4 Zopf
hair=dict(P=cp,N=cn,T=CM.T,uv=azeq(cA),dens=dens,st=ST)
# Pferdeschwanz: Schlauch mit eigener "Wurzel"-Fläche
n,m=15,14; tv=[];tt_=[];tu=[]
for i in range(n):
    u=i/(n-1); c=pt+np.array([0,.012-.21*u**1.25+.03*np.sin(u*2.6),.030*np.sin(u*2.2)+.012]); r=.0105+.021*np.sin(np.pi*min(1,u*1.05+.08))**.8*(1-.45*u); r=max(r,.004)
    for j in range(m): a_=2*np.pi*j/m; tv.append(c+np.array([np.cos(a_)*r,0,np.sin(a_)*r*.85])); tu.append([j/m*.25,u*.12])
for i in range(n-1):
    for j in range(m): a_=i*m+j;b_=i*m+(j+1)%m; tt_+=[[a_,b_,a_+m],[b_,b_+m,a_+m]]
tv=np.array(tv);tt_=np.array(tt_); 
if (normals(tv,tt_)[(n//2)*m]@np.array([1,0,0]))<0: tt_=tt_[:,::-1]
tP=np.array([tv-Jm['head']+JP['head'][k] for k in range(NS)]); tail=dict(P=tP,N=np.array([normals(p,tt_) for p in tP]),T=tt_,uv=np.array(tu))
hv_=np.unique(tri[(headw[tri]>.35).all(1)]); hp_=A[hv_]; ha=az(hp_); hr_=np.hypot(hp_[:,0],hp_[:,2]-hc[2]); hy_=hp_[:,1]-eyey; ea=~earm[hv_]
na,nt=48,18; bP=[];bU=[];bT=[]; ctop=hp_[:,1].max()-eyey
def rad(a,y):
    da=np.abs((ha-a+np.pi)%(2*np.pi)-np.pi); w=np.exp(-(da/.16)**2-((hy_-y)/.012)**2)*ea; return (w*hr_).sum()/w.sum() if w.sum()>1e-4 else 0
hl_=lambda a:np.interp(abs(a),[0,.45,.75,.95,1.10,1.28,3.2],[.066,.064,.054,.030,-.02,-.110,-.125])
for i in range(na+1):
    a=-np.pi+2*np.pi*i/na; ye=hl_(a); last=0; prev=0
    for j in range(nt):
        t=j/(nt-1); ph_=min(1,t/.42); y=ctop*np.cos(ph_*np.pi/2)**.62+.0 if t<.42 else ye*0
        y=ctop+.010-(ctop+.010-ye)*(1-np.cos(t*np.pi/2)) if ye>0 else (ctop+.010)-(ctop+.010-ye)*(t**1.7)
        q=rad(a,min(y,ctop-.004)) if y<ctop else 0; r0=0 if j==0 else q+.0075+.013*min(1,t*2)*(1 if ye<0 else .35); 
        if y<.02 and ye<0: r0=max(r0,prev*(1.0 if y>-.07 else .985))
        r0=max(r0,prev*.0); prev=max(prev if ye<0 else 0,r0); bP.append([np.sin(a)*r0,y+eyey,hc[2]-np.cos(a)*r0]); bU.append([i/na*1.35,t*.10+(i%2)*.0])
for i in range(na):
    for j in range(nt-1): a_=i*nt+j;b_=(i+1)*nt+j; bT+=[[a_,b_,a_+1],[b_,b_+1,a_+1]]
bP=np.array(bP);bT=np.array(bT)
g_=bP.reshape(na+1,nt,3); 
for _ in range(3): c_=g_[:-1].copy(); c_=(np.roll(c_,1,0)+np.roll(c_,-1,0)+2*c_)/4; g_=np.concatenate([c_,c_[:1]])
g_[:,1:-1]=(g_[:,:-2]+g_[:,2:]+2*g_[:,1:-1])/4; bP=g_.reshape(-1,3); 
wt=lambda P:np.array([normals(p,wb) for p in P]); wb=np.where(bT>=na*nt,bT-na*nt,bT); bn=normals(bP,wb); bn[na*nt:]=bn[:nt]; ca=np.abs(-np.pi+2*np.pi*(np.arange(len(bP))//nt)/na)
if (bn[(na//4)*nt+nt//2]@np.array([-1,0,0]))<0: bT=bT[:,::-1]; bn=-bn
kb=np.array([JP['head'][k]-Jm['head'] for k in range(NS)]); bP6=np.array([bP+kb[k] for k in range(NS)]); bob=dict(P=bP6,N=np.array([bn]*NS),T=bT,uv=np.array(bU))
# ------------------------------------------------ Schreiben
buf=bytearray(); meta={'bones':BN,'shapes':NS,'parts':{},'joints':{k:np.round(v,4).tolist() for k,v in JP.items()}}
def put(a):
    while len(buf)%4: buf.append(0)
    o=len(buf); buf.extend(a.tobytes()); return o
def geo(P,Nn,T):
    lo,hi=P.min((0,1)),P.max((0,1)); q=np.round((P-lo)/(hi-lo)*65535).astype('<u2'); return dict(n=P.shape[1],lo=lo.round(5).tolist(),hi=hi.round(5).tolist(),pos=put(q),nor=put(np.round(np.clip(Nn/np.maximum(np.linalg.norm(Nn,axis=2,keepdims=True),1e-9),-1,1)*127).astype('i1')),idx=put(T.astype('<u2')),ni=int(T.size))
for nm,p in parts.items():
    m=geo(p['P'],p['N'],p['T']); w=p['W']; o=np.argsort(-w,1)[:,:4]; ww=np.take_along_axis(w,o,1); ww/=ww.sum(1,keepdims=True); wi=np.round(ww*255).astype(int); wi[:,0]+=255-wi.sum(1)
    m['si']=put(o.astype('u1')); m['sw']=put(wi.astype('u1')); m['uv']=put(np.round(np.clip(p['uv'],0,2)*32767).astype('<u2'))
    if p['col'] is not None: m['col']=put(np.round(np.clip(p['col'],0,1)*255).astype('u1'))
    meta['parts'][nm]=m; print(nm,m['n'],m['ni']//3)
h=geo(hair['P'],hair['N'],hair['T']); h['uv']=put(np.round(hair['uv']*32767).astype('<u2')); h['dens']=put(np.round(hair['dens']*255).astype('u1')); h['st']=[]
for l,c,flat in hair['st']: h['st'].append(dict(len=put(np.round(l*1000).clip(0,255).astype('u1')),comb=put(np.round(dirn(c)*127).astype('i1')),flat=flat))
t=geo(tail['P'],tail['N'],tail['T']); t['uv']=put(np.round(tail['uv']*32767).astype('<u2')); meta['hair']=h; meta['tail']=t; u_=geo(bob['P'],bob['N'],bob['T']); u_['uv']=put(np.round(bob['uv']*32767/2).astype('<u2')); meta['bob']=u_; print('hair',h['n'],h['ni']//3)
er=[]
for g,s in (('helper-l-eye','L'),('helper-r-eye','R')):
    ii=np.unique(np.concatenate([f for f,x in zip(F,G) if x==g])); er.append([[*(SH[k][ii].min(0)+SH[k][ii].max(0))/2, float((SH[k][ii].max(0)-SH[k][ii].min(0)).max()/2)] for k in range(NS)])
meta['eyes']=np.round(er,5).tolist()
js=json.dumps(meta,separators=(',',':')).encode(); js+=b' '*(-len(js)%4)
open(OUT+'/human.bin','wb').write(struct.pack('<4sI',b'HUM1',len(js))+js+bytes(buf)); print('KB',os.path.getsize(OUT+'/human.bin')//1024)
import pickle; pickle.dump(dict(A=A,Jm=Jm,VY0=VY0,VY1=VY1,HMi=HM.i,HMj=HM.j,HMt=HM.t,huv=huv,ht=ht,hs=hs,N=N,eyey=eyey,hcz=hc),open('face.pkl','wb'))
