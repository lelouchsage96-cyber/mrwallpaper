import numpy as np, subprocess
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter as G, gaussian_filter1d as G1, distance_transform_edt as EDT
W,H=1440,3120; rng=np.random.default_rng(8)
Y,X=np.mgrid[0:H,0:W].astype('float32')
def font(q,s): return ImageFont.truetype(subprocess.check_output(['fc-match','-f','%{file}',q]).decode(),s)
def text(a,lines,y,s,q,col,lh=1.14,x=W/2,anc='mm'):
    im=Image.fromarray((a.clip(0,1)*255).astype('uint8'));D=ImageDraw.Draw(im);f=font(q,s)
    for i,l in enumerate(lines): D.text((x,y+i*s*lh),l,font=f,fill=col,anchor=anc)
    return np.asarray(im)/255.
def save(a,n,black=False,g=.006):
    z=rng.normal(0,g,(H,W,1))
    if black: z=z*np.clip(a.max(2,keepdims=True)*12,0,1)
    Image.fromarray((np.clip(a+z,0,1)*255).astype('uint8')).save(n)
# 4 eclipse
cx,cy,R=W*.5,H*.57,430
r=np.hypot(X-cx,Y-cy); th=np.arctan2(Y-cy,X-cx)
w=(.5+.5*np.cos(th+np.pi*.28))**2.6
out=np.clip(r-R,0,None)
rim=np.exp(-((r-R)/3.2)**2)*w*1.5+np.where(r>R,np.exp(-out/26)*.75*w+np.exp(-out/120)*.34*w+np.exp(-out/330)*.10*w**.8,0)
fx,fy=cx+R*np.cos(-np.pi*.28),cy+R*np.sin(-np.pi*.28); q=np.hypot(X-fx,Y-fy)
rim+=np.exp(-(q/20)**2)*1.6+np.exp(-q/55)*.55*(r>R-3)
v=1-np.exp(-rim*1.7); v=np.where(v<.012,0,v)
save(np.stack([v**1.75,v**1.22*.93,v**.85],2),'4.png',True)
# 5 text only on black
save(text(np.zeros((H,W,3)),["quiet is","also progress"],H*.50,112,'Inter Display:medium',(236,236,236),1.16,W*.12,'lm'),'5.png',True,0)
# 6 light from above + scripture
t=Y/H; ang=np.arctan2(X-W*.62,Y+H*.10)
n=np.interp(ang,np.linspace(-1,1,900),G1(np.random.default_rng(3).normal(0,1,900),9)*3.2)
ray=np.clip(.55+.5*n,0,1.3)*np.exp(-(ang/.30)**2)*np.exp(-t*1.75)
s=np.exp(-np.hypot((X-W*.62)/(W*.9),Y/(H*.36))*1.8)
L=ray*.62+s*.75
a=np.stack([.012+L*.92,.028+L*.90,.045+L*.76+.02*(1-t)],2)
d=rng.random((170,4))
for x,y,z,b in d:
    X0,Y0=int(x*W),int((.12+y*.7)*H); k=1+z*3; sl=np.s_[max(0,Y0-12):Y0+12,max(0,X0-12):X0+12]
    a[sl]+=(np.exp(-((X[sl]-X0)**2+(Y[sl]-Y0)**2)/k**2)*b*.9*L[min(Y0,H-1),min(X0,W-1)])[...,None]*np.array([1,.95,.8])
a=text(a,["Be still, and know","that I am God."],H*.60,104,'Cardo',(240,234,220),1.25)
a=text(a,["PSALM 46:10"],H*.695,36,'Inter:medium',(170,172,168))
save(a,'6.png')
# 7 red dunes
sun=np.hypot(X-W*.64,Y-H*.50)
a=np.stack([.30+.42*(t/.6).clip(0,1),.035+.12*(t/.6).clip(0,1)**2,.045+.05*(t/.6).clip(0,1)],2)
a+=np.exp(-np.clip(sun-190,0,None)/260)[...,None]*np.array([.28,.13,.07])
m=np.clip(190-sun,0,1)[...,None]; a=a*(1-m)+m*np.array([1,.83,.66])
for k,(b,A,f,p,c) in enumerate([(.575,.022,1.0,.4,(.62,.13,.10)),(.635,.035,.8,2.3,(.47,.075,.07)),(.72,.045,.7,4.6,(.32,.045,.05)),(.83,.045,.6,1.0,(.17,.025,.032))]):
    u=X/W*2*np.pi*f+p
    ridge=(b+A*np.sin(u)+A*.3*np.sin(2.1*u+1))*H
    dd=Y-ridge; m=np.clip(dd,0,1)[...,None]
    side=.5+.5*np.tanh((np.cos(u)+dd/420*.9-.25)*5)
    sh=(1.18-.50*side)*(1-.30*np.clip(dd/700,0,1))
    a=a*(1-m)+m*(np.array(c)*sh[...,None])
save(a,'7.png',g=.011)
# 8 chrome star
S=1500; yy,xx=np.mgrid[-1:1:S*1j,-1:1:S*1j]
p=.50; mask=(np.abs(xx)/.86)**p+(np.abs(yy)/.98)**p<1
D=EDT(mask); hgt=np.sqrt(np.clip(1-(1-np.clip(D/125,0,1))**2,0,1))*125; hgt=G(hgt,9)
gy,gx=np.gradient(hgt); nz=1/np.sqrt(gx**2+gy**2+1); nx,ny=-gx*nz,-gy*nz
e=ny*.95+.22*nx+.10*np.sin(nx*5+yy*3)
xp=[-1,-.72,-.45,-.2,-.04,.03,.2,.42,.7,1]
C=[[.97,1,1],[.80,.90,1],[.36,.52,.86],[.86,.94,1],[1,1,1],[.05,.07,.16],[.20,.26,.48],[.66,.74,.92],[.95,.90,1],[.45,.42,.70]]
col=np.stack([np.interp(e,xp,[c[i] for c in C]) for i in range(3)],2)
col+=(np.clip(nx*-.55+ny*-.6+nz*.58,0,1)**40)[...,None]*.7
al=G(mask.astype(float),1.1)[...,None]
bg=np.zeros((H,W,3)); g0=np.exp(-np.hypot((X-W/2)/760,(Y-H*.54)/950)**2*1.5)
bg+=np.array([.012,.016,.04])+g0[...,None]*np.array([.06,.12,.42])
st=Image.fromarray((np.dstack([col.clip(0,1),al])*255).astype('uint8'))
im=Image.fromarray((bg.clip(0,1)*255).astype('uint8'))
for sc,x,y in((1240,.5,.54),(250,.80,.375),(150,.20,.70)):
    z=st.resize((sc,sc),Image.LANCZOS); im.paste(z,(int(W*x-sc/2),int(H*y-sc/2)),z)
save(np.asarray(im)/255.,'8.png')
# 9 cream paper
pa=G(rng.normal(0,1,(H,W)),1.2)*.018+G(rng.normal(0,1,(H,W)),40)*.5
a=np.array([.925,.895,.835])+pa[...,None]
rr=np.hypot(X-W*.5,Y-H*.43); m=np.clip(250-rr,0,1)[...,None]
a=a*(1-m)+m*(np.array([.80,.22,.14])+pa[...,None]*1.6)
a=text(a,["Slow is","still forward."],H*.60,118,'Crimson Text',(44,36,32),1.1)
save(a,'9.png',g=.008)
