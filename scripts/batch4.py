# Batch 4 (13-15 Dec): aurora-veil (AMOLED), rest-is-part-of-it (quote), blue-hour-snow (minimal landscape)
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter as G, gaussian_filter1d as G1
W,H=1440,3120
Y,X=np.mgrid[0:H,0:W].astype('float32')

def save(a,name,seed=0):
    rng=np.random.default_rng(seed)
    a=np.clip(a,0,1)
    z=rng.normal(0,.005,a.shape[:2]+(1,))*np.clip(a.max(2,keepdims=True)*10,0,1)
    Image.fromarray((np.clip(a+z,0,1)*255+.5).astype('uint8')).save('images/'+name,quality=93)

# ---------- A. aurora veil over a still black lake ----------
def aurora():
    rng=np.random.default_rng(404)
    a=np.zeros((H,W,3),'float32')
    hz=H*.655
    # curtain base line: a slow S-curve across the frame
    xs=np.arange(W,dtype='float32')
    base=H*.60+np.sin(xs/W*2.6+.4)*H*.05+np.sin(xs/W*7.1)*H*.012
    # vertical rays: noise stretched vertically, varying along x
    rays=G1(rng.random(W).astype('float32'),2.0); rays=(rays-rays.min())/(rays.max()-rays.min())
    rays=.35+.65*rays**1.6
    env=np.clip(np.sin(xs/W*np.pi)**.8,0,1)*(.55+.45*G1(rng.random(W).astype('float32'),60)/.5)
    dy=base[None,:]-Y                         # height above curtain base
    up=np.where(dy>0,np.exp(-np.maximum(dy,0)/(H*.10)),np.exp(np.minimum(dy,0)/9))   # long fade upward, sharp bottom edge
    up=np.where(Y<H*.30,up*np.clip((Y-H*.22)/(H*.08),0,1),up)  # keep clock zone calm
    cur=up*rays[None,:]*env[None,:]
    cur=G(cur,(3,1.2))
    hgt=np.clip(dy/(H*.16),0,1)
    green=np.array([.20,1.0,.62]); violet=np.array([.55,.30,.95])
    col=green[None,None,:]*(1-hgt[...,None]**1.4)+violet[None,None,:]*(hgt[...,None]**1.4)
    a+=cur[...,None]*col*.85
    a+=G(cur,40)[...,None]*green*.25
    # sparse stars above, avoiding the top quarter mostly
    for _ in range(70):
        x,y=rng.random()*W,(0.27+rng.random()*.40)*H; b=rng.random()**3*.5+.04
        if y>hz: continue
        s=np.s_[max(int(y)-4,0):int(y)+5,max(int(x)-4,0):int(x)+5]
        a[s]+=(np.exp(-((X[s]-x)**2+(Y[s]-y)**2)/1.2)*b)[...,None]
    # lake: soft mirrored reflection, darker and smeared
    sky=a[:int(hz)][::-1]
    n=H-int(hz); refl=sky[:n]
    refl=G(refl,(6,2,0))*.32
    ripple=G(rng.normal(0,1,(n,W)),(1.2,30)); ripple=np.clip(1+ripple/ripple.std()*.5,0,2)
    fade=np.exp(-np.arange(n)/(n*.35))[:,None]
    a[int(hz):]=refl*(ripple*fade)[...,None]
    # thin black shoreline band
    shore=(np.abs(Y-hz)<6)
    a[shore]*=0.0
    save(a,'aurora-veil.jpg',404)

# ---------- B. quote: one warm thread of light ----------
def quote():
    a=np.zeros((H,W,3),'float32')
    ly=H*.50
    line=np.exp(-((Y-ly)/1.6)**2)*np.clip(1-np.abs(X-W/2)/(W*.34),0,1)**1.5
    glow=G(line,26)*6
    warm=np.array([1.0,.78,.52])
    a+=(line*.95)[...,None]*np.array([1,.93,.82])+glow[...,None]*warm*.55
    a+=(np.exp(-((Y-ly)/220)**2)*np.exp(-((X-W/2)/420)**2)*.035)[...,None]*warm
    im=Image.fromarray((np.clip(a,0,1)*255).astype('uint8'))
    d=ImageDraw.Draw(im)
    f=ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-ExtraLight.otf',74)
    for i,t in enumerate(['rest is part of it.']):
        w=d.textlength(t,font=f)
        d.text(((W-w)/2,ly+120),t,font=f,fill=(232,226,216))
    a=np.asarray(im).astype('float32')/255
    save(a,'rest-is-part-of-it.jpg',7)

# ---------- C. blue hour over snow hills ----------
def snow():
    rng=np.random.default_rng(1212)
    t=Y/H
    top=np.array([.010,.016,.045]); mid=np.array([.08,.13,.28]); low=np.array([.30,.38,.58])
    k=np.clip((t-.20)/.42,0,1)[...,None]
    sky=top*(1-k)+mid*k
    k2=np.clip((t-.50)/.14,0,1)[...,None]**1.5
    sky=sky*(1-k2)+low*k2
    a=sky.copy()
    # evening star
    vx,vy=W*.68,H*.40
    dv=np.hypot(X-vx,Y-vy)
    a+=(np.exp(-dv**2/3.0)*.95+np.exp(-dv/22)*.10)[...,None]*np.array([1,.96,.88])
    xs=np.arange(W,dtype='float32')
    layers=[(.62,.030,1.3,np.array([.42,.50,.70])),(.68,.034,2.1,np.array([.55,.63,.80])),
            (.75,.040,1.7,np.array([.66,.73,.88])),(.83,.050,2.6,np.array([.76,.82,.94]))]
    for i,(yb,amp,fr,c) in enumerate(layers):
        ph=rng.random()*6.28
        ridge=H*yb-np.sin(xs/W*np.pi*fr+ph)*H*amp-np.sin(xs/W*np.pi*fr*2.7+ph*2)*H*amp*.25
        m=np.clip((Y-ridge[None,:])/1.4+.5,0,1)
        # snow shading: brighter at the crest, cooler in the hollow below
        dd=np.clip(Y-ridge[None,:],0,None)
        shade=c[None,None,:]*(.70+.30*np.exp(-dd/(H*.035)))[...,None]*(.80+.06*i)
        rim=np.exp(-np.clip(Y-ridge[None,:],0,None)/5)*m*.10
        a=a*(1-m[...,None])+shade*m[...,None]+rim[...,None]
    # gentle atmospheric haze between layers
    a+=(np.exp(-((Y-H*.63)/120)**2)*.03)[...,None]*np.array([.7,.8,1])
    a=a*.88*(1-.30*np.clip((Y/H-.86)/.14,0,1))[...,None]
    save(a,'blue-hour-snow.jpg',1212)

if __name__=='__main__':
    aurora(); quote(); snow()
