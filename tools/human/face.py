"""Gesichtsmasken im UV des Kopfes: oben R=Lippen G=Brauen/Wimpern B=Rötung, unten R=Bartschatten G=Verschattung B=Haaransatz"""
import pickle,sys; from mhlib import *; from PIL import Image, ImageDraw, ImageFilter
d=pickle.load(open('face.pkl','rb')); A,Jm,N=d['A'],d['Jm'],d['N']; Z=1024; rs=np.random.RandomState(4)
hi,hj,ht=[d[k] for k in('HMi','HMj','HMt')]; mix=lambda x:(x[hi]*(1-ht)+x[hj]*ht)[d['hs']]; uv=d['huv']; T=d['ht']
P=np.stack([mix(A[:,k]) for k in range(3)],1)
def raster(val):
    val=np.atleast_2d(val.T).T; im=np.zeros((Z,Z,val.shape[1])); order=np.argsort(np.hypot(P[:,0],P[:,2]-d['hcz'][2])[T].mean(1))
    for off in (0,-1):
        q=np.stack([(uv[:,0]+off)*Z,(1-uv[:,1])*Z],1)
        for t in T[order]:   # außen liegende Flächen zuletzt (Mundhöhle, Nasenlöcher und Augenhöhlen liegen innen)
            a,b,c=q[t]; x0,y0=np.floor(np.min(q[t],0)).astype(int); x1,y1=np.ceil(np.max(q[t],0)).astype(int)+1; x0,y0=max(x0,0),max(y0,0); x1,y1=min(x1,Z),min(y1,Z)
            if x1<=x0 or y1<=y0: continue
            X,Y=np.meshgrid(np.arange(x0,x1)+.5,np.arange(y0,y1)+.5); D=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
            if abs(D)<1e-9: continue
            u=((X-a[0])*(c[1]-a[1])-(c[0]-a[0])*(Y-a[1]))/D; v=((b[0]-a[0])*(Y-a[1])-(X-a[0])*(b[1]-a[1]))/D; m=(u>=-.02)&(v>=-.02)&(u+v<=1.02)
            im[y0:y1,x0:x1][m]=(val[t[0]]*(1-u-v)[...,None]+val[t[1]]*u[...,None]+val[t[2]]*v[...,None])[m]
    return im
mag=lambda n:np.linalg.norm(target(n,N),axis=1)
lip=np.maximum(mag('mouth/mouth-upperlip-volume-incr'),mag('mouth/mouth-lowerlip-volume-incr')); lip=np.clip(lip/np.quantile(lip[lip>1e-4],.6),0,1)
print('lip verts',(lip>0).sum(), 'y', A[lip>.5][:,1].min(),A[lip>.5][:,1].max(),'x',A[lip>.5][:,0].max(),'eye y',d['eyey'])
brow=mag('eyebrows/eyebrows-trans-up'); brow/=brow.max()
bm=brow>.8; print('brow',A[bm].min(0),A[bm].max(0))
im=raster(np.stack([mix(lip),mix(brow),P[:,0],P[:,1],P[:,2]],1)); L,Bw,X,Y,ZZ=[im[...,k] for k in range(5)]
bl=lambda a,r:np.asarray(Image.fromarray(np.uint8(np.clip(a,0,1)*255)).filter(ImageFilter.GaussianBlur(r)))/255.
lipm=np.clip((bl(L,2.0)-.28)/.35,0,1)*(ZZ<-.05)
E=Jm['eyeL']; ex,ey=abs(E[0]),E[1]; front=(ZZ<Jm['head'][2])
# Brauen: Härchen im UV zeichnen, Lage aus der 3D-Position
br=Image.new('L',(Z,Z),0); dr=ImageDraw.Draw(br)
from scipy.spatial import cKDTree
ok=front&(np.abs(Y-ey)<.05)&(np.abs(X)<.075); yy,xx=np.nonzero(ok); tree=cKDTree(np.stack([X[ok],Y[ok]],1))
def px(x,y):
    k=tree.query([x,y])[1]; return xx[k],yy[k]
for s in(-1,1):
    for k in range(430):
        u=rs.rand(); x=ex-.0165+u*.040; yc=ey+.0205+.0075*np.sin(min(1,u*1.25)*np.pi*.62)-.006*max(0,u-.6)*2.2; w=(.0052*(1-u)**.6+.0012)*(1 if u>.06 else .7); y=yc+(rs.rand()-.5)*w*1.7
        a=np.interp(u,[0,.25,1],[1.35,.6,-.15])+(rs.rand()-.5)*.35; l=.0042+rs.rand()*.003; p,q=px(s*x,y),px(s*(x+np.cos(a)*l),y+np.sin(a)*l*.8); dr.line([p,q],fill=int(110+rs.rand()*120),width=2)
brm=np.asarray(br.filter(ImageFilter.GaussianBlur(.9)))/255.; brm=np.clip(brm*1.15+bl(brm,5)*.35,0,1)
# Lidrand: Punkte des Wimpernhelfers
lash=np.zeros((Z,Z)); 
for up,gk in ((1,('helper-l-eyelashes-1','helper-r-eyelashes-1')),(0,('helper-l-eyelashes-2','helper-r-eyelashes-2'))):
    ii=np.unique(np.concatenate([f for f,g in zip(F,G) if g in gk])); 
    t=cKDTree(A[ii]); dd=np.full((Z,Z),9.); o2=front&(np.abs(Y-ey)<.02); dd[o2]=t.query(np.stack([X[o2],Y[o2],ZZ[o2]],1))[0]; print(gk,len(ii),dd.min()); lash=np.maximum(lash,np.exp(-(dd/.0016)**2)*(.95 if up else .5))
g=lambda x,y,rx,ry:np.exp(-(((np.abs(X)-x)/max(rx,1e-3))**2+((Y-y)/max(ry,1e-3))**2))*front
ly=A[lip>.5][:,1].mean(); 
red=.55*g(.036,ey-.042,.018,.016)+.55*g(0,ey-.043,.012,.012)+.25*g(ex,ey-.012,.016,.008)
mx=np.abs(X); topl=np.interp(mx,[0,.021,.030,.048,.066,.08],[ly+.021,ly+.017,ly-.002,ly+.006,ly+.030,ly+.045]); low=ly-.062
st=np.clip((topl-Y)/.006+.5,0,1)*np.clip((Y-low)/.014,0,1)*front*(1-np.clip(lipm*1.5,0,1))*np.clip((.0,)[0]+(Jm['head'][2]+.012-ZZ)/.008,0,1)
sn=rs.rand(Z,Z); st=bl(st,3)*(.45+.55*bl((sn>.62)*1.,.7)*1.6)
nn=im*0; vn=np.zeros((N,3)); 
tri=[]; 
for f,gg in zip(F,G):
    if gg=='body': tri.append(f[:3]); tri.append([f[0],f[2],f[-1]])
tri=np.array(tri); fn=np.cross(A[tri[:,1]]-A[tri[:,0]],A[tri[:,2]]-A[tri[:,0]]); [np.add.at(vn,tri[:,k],fn) for k in range(3)]; vn/=np.linalg.norm(vn,axis=1,keepdims=True)+1e-12
cur=np.zeros(N); c=np.zeros(N)
for a,b in ((0,1),(1,2),(2,0)):
    for i,j in((tri[:,a],tri[:,b]),(tri[:,b],tri[:,a])): e=A[j]-A[i]; np.add.at(cur,i,(e*vn[i]).sum(1)/(np.linalg.norm(e,axis=1)+1e-6)); np.add.at(c,i,1)
cur/=np.maximum(c,1); cav=raster(mix(np.clip(cur*2.2,0,1))[:,None])[...,0]; cav=bl(cav,2.5)
nostr=np.zeros(1)
line=lambda a:np.interp(a,[0,.45,.75,.95,1.12,1.25,1.42,1.55,1.72,1.9,2.1,2.5,3.2],[.068,.066,.058,.040,.030,-.012,-.022,.034,.036,.005,-.045,-.075,-.082])
az=np.abs(np.arctan2(X,-(ZZ-d['hcz'][2]))); hl=np.clip((Y-ey-line(az)+.004)/.010,0,1)
up=np.stack([lipm,np.maximum(brm,0),np.clip(red,0,1)],2); lo=np.stack([st,cav,hl],2)
# Wimpern in eigener Stufe: Brauen <=.8, Wimpern mit in Lippenkanal negativ nicht möglich -> dunkle Linie in Verschattung
lo[...,1]=np.maximum(lo[...,1]*.75,lash)
o=np.uint8(np.clip(np.concatenate([up,lo],0),0,1)*255); Image.fromarray(o).save(sys.argv[1]+'/human-face.png',optimize=False)
Image.fromarray(o).save('face_prev.png'); import os; print(os.path.getsize(sys.argv[1]+'/human-face.png')//1024,'KB')
