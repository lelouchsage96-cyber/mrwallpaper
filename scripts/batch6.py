# Batch 6 (17 Dec): moon-cabin-hill (night landscape, from blue-hour-snow + "house on a hill under the moon" trend),
# candle-on-black (AMOLED, from eclipse + winter/dark-academia candlelight trend)
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as G, gaussian_filter1d as G1
W,H=1440,3120
Y,X=np.mgrid[0:H,0:W].astype('float32')
def save(a,name,seed=0,g=.006,black=True):
    rng=np.random.default_rng(seed); a=np.clip(a,0,1)
    z=rng.normal(0,g,a.shape[:2]+(1,))
    if black: z=z*np.clip(a.max(2,keepdims=True)*10,0,1)
    Image.fromarray((np.clip(a+z,0,1)*255+.5).astype('uint8')).save('images/'+name,quality=93)
def stars(a,rng,n,y0,y1,maxb=.5):
    for _ in range(n):
        x,y=rng.random()*W,(y0+rng.random()*(y1-y0))*H; b=rng.random()**3*maxb+.03
        s=np.s_[max(int(y)-4,0):int(y)+5,max(int(x)-4,0):int(x)+5]
        a[s]+=(np.exp(-((X[s]-x)**2+(Y[s]-y)**2)/1.1)*b)[...,None]*np.array([.9,.95,1])
    return a

def cabin():
    rng=np.random.default_rng(1701); t=Y/H
    c0=np.array([.012,.016,.04]); c1=np.array([.05,.07,.15]); c2=np.array([.13,.16,.27])
    k=np.clip(t/.62,0,1)[...,None]
    a=c0*(1-k)**1.0+c1*k*(1-k)*2+c2*k**3
    a=a*1.0
    mx,my=W*.30,H*.33
    d=np.hypot(X-mx,Y-my)
    a+=(np.exp(-d/260)*.10+np.exp(-d/90)*.06)[...,None]*np.array([.7,.8,1])
    a=stars(a,rng,420,.22,.6,.45)
    disc=np.clip((70-d)/2.0,0,1)
    a=a*(1-disc[...,None])+disc[...,None]*np.array([.96,.95,.90])
    xs=np.arange(W,dtype='float32')
    def ridge(base,amp,s1,s2,seed):
        r=np.random.default_rng(seed)
        return base+G1(r.normal(0,1,W).astype('float32'),s1)*amp+G1(r.normal(0,1,W).astype('float32'),s2)*amp*3
    # far hills
    for base,amp,col,seed in [(.60,70,np.array([.14,.17,.28]),3),(.665,90,np.array([.21,.25,.37]),5)]:
        e=ridge(H*base,amp,25,140,seed)
        m=np.clip((Y-e[None,:])/1.5,0,1)
        sh=np.clip((Y-e[None,:])/(H*.25),0,1)[...,None]
        a=a*(1-m[...,None])+m[...,None]*(col*(1-sh*.5))
    # near snowy hill, a smooth dome
    hx=W*.62
    e=H*.74-np.exp(-((xs-hx)/(W*.55))**2)*H*.09+G1(np.random.default_rng(9).normal(0,1,W).astype('float32'),60)*20
    m=np.clip((Y-e[None,:])/1.5,0,1)
    lit=np.clip(1-(X-mx)/W*0.6,0,1)
    depth=np.clip((Y-e[None,:])/(H*.26),0,1)
    snow=np.array([.48,.55,.72])[None,None,:]*(0.75+.25*lit[...,None])*(1-depth[...,None]*.55)
    a=a*(1-m[...,None])+m[...,None]*snow
    # cabin on hilltop
    ci=int(hx); top=e[ci]
    cw,chh=150,95; x0=hx-cw/2; yb=top+18
    body=(X>x0)&(X<x0+cw)&(Y>yb-chh)&(Y<yb)
    roofh=80; rx=np.abs(X-hx)
    roof=(Y<yb-chh+8)&(Y>yb-chh-roofh)&(rx<(cw/2+22)*(1-(yb-chh+8-Y)/(roofh+8)))
    chim=(X>hx+28)&(X<hx+48)&(Y>yb-chh-roofh+5)&(Y<yb-chh-20)
    sil=(body|roof|chim).astype('float32'); sil=G(sil,.7)
    a=a*(1-sil[...,None])+sil[...,None]*np.array([.02,.025,.045])
    # snow on roof
    rs=roof&(Y<yb-chh-roofh+(rx*(roofh+8)/(cw/2+22))+10)
    rs=G(rs.astype('float32'),.8)
    a=a*(1-rs[...,None]*.85)+rs[...,None]*.85*np.array([.55,.6,.75])
    # warm windows + glow
    for wx in [hx-40,hx+18]:
        win=(np.abs(X-wx-11)<13)&(np.abs(Y-(yb-52))<16)
        a[win]=np.array([1.0,.72,.36])
        gd=np.hypot(X-wx-11,Y-(yb-52))
        a+=(np.exp(-gd/60)*.18*(Y>yb-chh-roofh))[...,None]*np.array([1,.6,.25])*(1-body[...,None])
    # glow on snow below
    gs=np.exp(-((X-hx)/160)**2-((Y-yb-30)/60)**2)*m
    a+=gs[...,None]*.10*np.array([1,.65,.3])
    # foreground dark
    a=a*(1-.55*np.clip((t-.86)/.14,0,1))[...,None]
    save(a,'moon-cabin-hill.jpg',1701)

def candle():
    rng=np.random.default_rng(1711)
    a=np.zeros((H,W,3),'float32')
    cx=W*.5; ft=H*.50  # flame tip
    fb=ft+150          # flame base
    # glow
    d=np.hypot((X-cx)*1.0,(Y-(ft+90))*0.85)
    a+=(np.exp(-d/420)*.16+np.exp(-d/150)*.20)[...,None]*np.array([1,.55,.2])
    # candle body
    cw=120; top=fb+30; bot=H*.80
    body=((np.abs(X-cx)<cw)&(Y>top)&(Y<bot))|(((X-cx)/cw)**2+((Y-top)/16)**2<1)
    # melted top edge: slight dip
    u=np.clip((X-cx)/cw,-1,1); shade=np.sqrt(np.clip(1-u**2,0,1))*(1-.25*u)
    lightfall=np.exp(-(Y-top)/420)
    bodycol=np.array([.95,.86,.72])[None,None,:]*(0.05+0.62*lightfall[...,None]*(0.25+0.75*shade[...,None]))
    bm=G(body.astype('float32'),1.0)
    a=a*(1-bm[...,None])+bm[...,None]*bodycol
    # rim glow on top of wax (translucency)
    rim=np.clip(1-((X-cx)/cw)**2-((Y-top)/16)**2,0,1)**.5
    a+=rim[...,None]*.35*np.array([1,.75,.45])
    # wick
    wick=(np.abs(X-cx)<3)&(Y>fb-10)&(Y<top+4)
    a[wick]=np.array([.06,.04,.03])
    # flame: teardrop
    fy=(Y-ft)/(fb-ft)  # 0 tip .. 1 base
    wobble=np.sin(fy*3.2)*4
    w=np.where((fy>0)&(fy<1.15),38*np.sqrt(np.clip(fy,0,1))*np.clip((1.15-fy)/.35,0,1)**.5,0)
    r=np.abs(X-cx-wobble)/np.maximum(w,1e-3)
    f=np.clip(1-r,0,1)*(w>0)
    f=G(f.astype('float32'),2.5)
    core=G(np.clip(1-r*1.6,0,1)*(fy>.45)*(w>0),3)
    fcol=np.array([1.0,.78,.38]); ccol=np.array([1.0,.97,.88])
    a=a*(1-f[...,None])+f[...,None]*fcol
    a=a*(1-core[...,None]*.9)+core[...,None]*.9*ccol
    blue=G((np.clip(1-r,0,1)*(fy>.95)*(fy<1.12)*(w>0)).astype('float32'),3)
    a=a*(1-blue[...,None]*.5)+blue[...,None]*.5*np.array([.3,.4,.9])
    a+=(np.exp(-np.hypot(X-cx,Y-(ft+100))/40)*.25)[...,None]*np.array([1,.8,.5])
    # reflection on surface below
    surf=np.exp(-((Y-bot-8)/7)**2)*np.exp(-((X-cx)/300)**2)
    a+=surf[...,None]*.10*np.array([1,.6,.3])
    save(a,'candle-on-black.jpg',1711)
cabin(); candle()
