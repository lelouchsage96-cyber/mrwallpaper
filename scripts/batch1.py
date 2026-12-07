import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter as G, gaussian_filter1d as G1
import subprocess
W,H=1440,3120
rng=np.random.default_rng(4)
def font(q,s):
    return ImageFont.truetype(subprocess.check_output(['fc-match','-f','%{file}',q]).decode(),s)
def save(a,n,black=False):
    g=rng.normal(0,.006,(H,W,1)); 
    if black: g=g*np.clip(a.max(2,keepdims=True)*12,0,1)
    Image.fromarray((np.clip(a+g,0,1)*255+rng.random((H,W,1))*(0 if black else .99)).clip(0,255).astype('uint8')).save(n)
Y,X=np.mgrid[0:H,0:W].astype('float32')
# 1 gold silk ribbon from fine filaments
L=np.zeros((H,W),'float32'); C=np.zeros((H,W),'float32')
y=np.arange(H); t=y/H
N=170
for i in range(N):
    u=i/(N-1)
    tw=np.sin(2*np.pi*(t*1.05+.12))               # twist
    c=.5+.20*np.sin(2*np.pi*(t*.8+.02))+.05*np.sin(2*np.pi*t*1.9+1)
    w=.30*tw+.05*np.sin(2*np.pi*(t*2.1+u*.35))
    x=(c+(u-.5)*w*1.5+.02*np.sin(6*t*np.pi+u*5))*W
    b=(.18+.82*np.exp(-((u-(.5+.45*np.sin(2*np.pi*t*1.3+.6)))**2)/.035))
    b=b*np.exp(-((t-.56)/.27)**4)
    x0=np.floor(x).astype(int); f=x-x0
    for k,wt in((0,1-f),(1,f)):
        xx=x0+k; m=(xx>=0)&(xx<W); L[y[m],xx[m]]+=(b*wt)[m]
L=G(L,(.8,.8))
glow=G(L,14)*1.0+G(L,60)*.55
v=L*1.25+glow*.30
v=1-np.exp(-v*1.5)
v=np.where(v<.012,0,v)
gold=np.stack([v**.85*1.0,v**1.25*.80,v**2.1*.52],2)
save(gold,'1.png',True)
# 2 dawn + quote
t=(Y/H)
hz=.80+.0*X
ridge=lambda s,a,b:(b+a*G1(np.random.default_rng(s).normal(0,1,W+800),70)[400:-400]*8+a*.25*G1(np.random.default_rng(s+9).normal(0,1,W+800),14)[400:-400]*4)
d=np.clip((hz-t)/.8,0,1)
r=np.sqrt(((X-W*.5)/(W*.95))**2+((Y-H*.81)/(H*.20))**2)
e=np.exp(-r*1.75)
sky=np.stack([.018+e*1.05+.03*(1-d),.022+e**1.45*.74+.03*(1-d),.040+e**1.9*.50+.06*(1-d)**2],2)
for s,a,b,col in((1,.013,.805,(.20,.105,.085)),(2,.016,.845,(.085,.05,.052)),(3,.016,.90,(.018,.014,.018))):
    rr=ridge(s,a,b)[None,:]*H
    m=np.clip(Y-rr,0,1)[...,None]
    fade=np.exp(-np.clip(Y-rr,0,None)/260)[...,None]
    layer=np.array(col)*(.55+.45*fade)
    sky=sky*(1-m)+layer*m
im=Image.fromarray((sky.clip(0,1)*255).astype('uint8'));D=ImageDraw.Draw(im)
f=font('Crimson Text',124)
for i,l in enumerate(["Nobody saw","the mornings."]): D.text((W/2,H*.455+i*138),l,font=f,fill=(238,230,220),anchor='mm')
save(np.asarray(im)/255.,'2.png')
# 3 cross on hill, large moon
cx,cy,R=W*.5,H*.60,470
r=np.hypot(X-cx,Y-cy)
n=sum(G(rng.normal(0,1,(H//4,W//4)),s)*s*k for s,k in((6,.5),(16,.8),(40,1.2)))
n=np.asarray(Image.fromarray(n.astype('float32')).resize((W,H),Image.BICUBIC))
disc=np.clip((R-r)/2.5,0,1)
sh=(.86+.07*np.clip(n,-2.2,2.2))*(1-.22*(r/R)**3)
halo=np.exp(-np.clip(r-R,0,None)/210)*.30+np.exp(-np.clip(r-R,0,None)/700)*.10
base=np.array([.016,.022,.036])
a=base+halo[...,None]*np.array([.62,.74,1.0])
a=a*(1-disc[...,None])+(disc*sh)[...,None]*np.array([.96,.95,.90])
hill=H*.715+((X-cx)/W)**2*520+6*np.sin(X/90)+3*np.sin(X/31)
m=np.clip(Y-hill,0,1)
cw=11
cr=((abs(X-cx)<cw)&(Y>H*.715-400)&(Y<H*.73))|((abs(X-cx)<118)&(abs(Y-(H*.715-285))<cw))
m=np.maximum(m,G(cr.astype('float32'),.8))[...,None]
mist=np.exp(-((Y-H*.80-60*np.sin(X/300))/170)**2)*.05*(Y>hill)
a=a*(1-m)+m*np.array([.010,.012,.018])+mist[...,None]*np.array([.6,.75,1])
save(a,'3.png')
