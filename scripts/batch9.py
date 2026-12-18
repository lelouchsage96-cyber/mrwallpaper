# Batch 9 (18 Dec 2026): ringed planet on black, lighthouse night, champagne-sage grain gradient
import numpy as np, cv2, sys
np.seterr(all="ignore")
from scipy.ndimage import gaussian_filter
W,H=1440,3120
OUT=sys.argv[1] if len(sys.argv)>1 else 'images'
def save(img,name):
    cv2.imwrite(f'{OUT}/{name}',cv2.cvtColor((np.clip(img,0,1)*255).astype(np.uint8),cv2.COLOR_RGB2BGR),[cv2.IMWRITE_JPEG_QUALITY,93])
def grain(img,seed,amt=.03):
    g=np.random.default_rng(seed).normal(0,1,img.shape[:2]).astype(np.float32)
    return img+gaussian_filter(g,.6)[...,None]*amt
y,x=np.mgrid[0:H,0:W].astype(np.float32)

# 1) Ringed planet on true black
def planet():
    img=np.zeros((H,W,3),np.float32)
    cx,cy,R=W*.5,H*.58,270.
    # tilted ring geometry
    ang=np.deg2rad(-18); ca,sa=np.cos(ang),np.sin(ang)
    dx,dy=x-cx,y-cy
    rx=dx*ca+dy*sa; ry=(-dx*sa+dy*ca)/0.26
    rr=np.sqrt(rx**2+ry**2)
    band=((rr>R*1.35)&(rr<R*2.15)).astype(np.float32)
    bands=0.55+0.45*np.sin(rr/R*38)*np.sin(rr/R*9+1)
    gap=1-np.exp(-((rr-R*1.78)/(R*.03))**2)
    ringa=gaussian_filter(band,1.5)*bands*gap*.85
    ringcol=np.array([.86,.80,.70],np.float32)
    # planet body with light from upper-left
    d=np.sqrt(dx**2+dy**2); inside=d<R
    nz=np.sqrt(np.clip(1-(d/R)**2,0,1))
    nx,ny=dx/R,dy/R
    L=np.array([-.55,-.45,.70]); L/=np.linalg.norm(L)
    lam=np.clip(nx*L[0]+ny*L[1]+nz*L[2],0,1)
    lat=(-dx*sa+dy*ca)/R
    stripes=.5+.5*np.sin(lat*14+np.sin(lat*5)*1.2)
    body=np.dstack([.32+.30*stripes,.44+.25*stripes,.62+.18*stripes])
    body=body*(lam[...,None]**1.1)*1.05
    rim=np.exp(-((d-R)/6)**2)*.35*np.clip(lam*2+.2,0,1)
    behind=ry<0  # ring part behind planet (upper half in ring frame)
    ringlayer=ringa[...,None]*ringcol
    # ring shadow on planet (lower front ring casts on body slightly)
    img+=np.where((~inside|~behind)[...,None],0,0)
    img=np.where(inside[...,None],0,ringlayer*np.where(behind,1,0)[...,None])
    img=np.where(inside[...,None],body,img)
    img+=rim[...,None]*np.array([.6,.75,1])
    front=(~behind).astype(np.float32)
    # ring lit less where it passes the planet's shadow (behind-right)
    shadow=np.clip(1-np.exp(-((rx-0)/(R*1.0))**2)*(ry>0)*(rx>-R*.2)*.0,0,1)
    img=img*(1-ringa[...,None]*front[...,None])+ringlayer*front[...,None]*shadow[...,None]
    # sparse stars, few, faint
    rng=np.random.default_rng(91); st=np.zeros((H,W),np.float32)
    for _ in range(140):
        sx,sy=rng.integers(0,W),rng.integers(0,H)
        if np.hypot(sx-cx,sy-cy)<R*2.4: continue
        st[sy,sx]=rng.uniform(.25,1)
    st=gaussian_filter(st,1.1)*6
    img+=np.clip(st,0,1)[...,None]*np.array([.85,.9,1])
    img=np.clip(img,0,1)
    save(img,'ringed-planet-black.jpg')

# 2) Lighthouse on dark cliffs, night sea
def lighthouse():
    t=y/H
    sky=np.dstack([.02+.05*t,.03+.08*t,.08+.17*t])
    img=sky.copy()
    rng=np.random.default_rng(5); st=np.zeros((H,W),np.float32)
    for _ in range(900):
        sx,sy=rng.integers(0,W),rng.integers(0,int(H*.6))
        st[sy,sx]=rng.uniform(.2,1)**2
    img+=np.clip(gaussian_filter(st,.9)*4,0,1)[...,None]*np.array([.9,.92,1])*(1-t[...,None]*1.2).clip(0,1)
    horizon=H*.70
    lx,ly=W*.76,H*.58   # lamp position
    # beam sweeping left, soft cone
    ang=np.arctan2(y-ly,x-lx); dirn=np.deg2rad(192)
    da=np.angle(np.exp(1j*(ang-dirn)))
    dist=np.hypot(x-lx,y-ly)
    beam=np.exp(-(da/0.06)**2)*np.exp(-dist/1400)*.55
    img+=beam[...,None]*np.array([1,.86,.6])*(y<horizon)[...,None]
    glow=np.exp(-dist/90)*.9+np.exp(-dist/380)*.18
    img+=glow[...,None]*np.array([1,.82,.5])
    # sea
    sea=y>=horizon
    st_=(y-horizon)/(H-horizon)
    seacol=np.dstack([.02+.02*st_,.04+.03*st_,.09+.03*st_])
    wav=.5+.5*np.sin(y/ (6+st_*30)+np.sin(x/180+y/40)*1.5)
    refl=np.exp(-((x-W*.30)/(60+st_*260))**2)*wav*(1-st_)**1.4*.10+ (wav>.93)*(1-st_)**2*.035
    img=np.where(sea[...,None],seacol+refl[...,None]*np.array([1,.8,.5]),img)
    # cliff silhouette (right side), with lighthouse on top
    xs=np.arange(W)
    rn=np.random.default_rng(8)
    prof=gaussian_filter(rn.normal(0,1,W),40)*90
    prof=prof*.35
    top=H*.655+prof+((W*.62-xs).clip(0)/ (W*.12))**2*H*.05
    top=np.minimum(top,H*1.0)
    cliff=y>top[None,:]
    cliffcol=np.array([.012,.016,.03])
    img=np.where(cliff[...,None],cliffcol,img)
    # lighthouse tower: tapered body, gallery, lantern, dome (anti-aliased by supersampled mask)
    base_y=top[int(lx)]+6; top_y=ly+26
    f=np.clip((y-top_y)/(base_y-top_y),0,1)
    hw=20+f*16
    tower=(y>=top_y)&(y<=base_y)&(np.abs(x-lx)<hw)
    gallery=(y>=top_y-6)&(y<top_y+4)&(np.abs(x-lx)<32)
    lantern=(y>=ly-24)&(y<top_y-6)&(np.abs(x-lx)<17)
    dome=((x-lx)**2/20**2+(y-(ly-24))**2/18**2<1)&(y<ly-24)
    sil=(tower|gallery|dome).astype(np.float32)
    sil=gaussian_filter(sil,.8)
    img=img*(1-sil[...,None])+cliffcol*1.5*sil[...,None]
    lamp=gaussian_filter(lantern.astype(np.float32),.8)
    img=img*(1-lamp[...,None])+np.array([1,.88,.6])*lamp[...,None]
    img=gaussian_filter(img,(1,1,0))
    img+=np.exp(-np.hypot(x-lx,y-ly)/50)[...,None]*np.array([1,.85,.55])*.45
    img=grain(np.clip(img,0,1),6,.018)
    save(img,'lighthouse-night.jpg')

# 3) Champagne / sage / rose grain gradient (grain_gradients.py method, new seed, warp, frequency)
def noise(rng,h,w,s):
    n=rng.normal(0,1,(h//s+3,w//s+3)).astype(np.float32)
    return cv2.resize(n,(w+3*s,h+3*s),interpolation=cv2.INTER_CUBIC)[:h,:w]
def grad(seed,cols,name,warp=1.0,freq=4.6,tilt=(1.6,3.4)):
    rng=np.random.default_rng(seed); h,w=780,360
    yy,xx=np.mgrid[0:h,0:w].astype(np.float32)
    f=lambda s,k:cv2.GaussianBlur(noise(rng,h,w,s),(0,0),k)
    qx=f(260,40)*90*warp; qy=f(260,40)*140*warp
    mx=xx+qx; my=yy+qy
    u=mx/w*tilt[0]+my/h*tilt[1]
    base=np.sin(u*freq+np.sin(my/h*5.2+2.0)*1.9)+0.35*np.sin(u*1.1-mx/w*2.4+1.3)
    base=cv2.GaussianBlur(base.astype(np.float32),(0,0),7)
    v=(base-base.min())/(base.max()-base.min())
    v=cv2.resize(v,(W,H),interpolation=cv2.INTER_CUBIC)
    stops=np.linspace(0,1,len(cols)); C=np.array(cols,np.float32)/255
    img=np.dstack([np.interp(v,stops,C[:,i]) for i in range(3)]).astype(np.float32)
    g=np.random.default_rng(seed+1).normal(0,1,(H,W)).astype(np.float32)
    g=cv2.GaussianBlur(g,(0,0),.6)
    img=img+g[...,None]*.07*(0.6+0.4*v[...,None])
    save(img,name)

if __name__=='__main__':
    planet(); lighthouse()
    grad(47,[(58,74,62),(132,154,128),(222,206,176),(240,200,186)],'grain-champagne-sage.jpg',warp=1.0,freq=5.2,tilt=(-1.2,3.6))
