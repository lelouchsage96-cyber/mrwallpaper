# Batch 12 (19 Dec 2026 evening run): fence line in moonlit snow, peach-plum grain, crescent and star on black,
# navy-silver grain, own solstice quote, John 1:5 (KJV) over a dawn glow
import numpy as np, cv2, sys
np.seterr(all="ignore")
from scipy.ndimage import gaussian_filter
from PIL import Image, ImageDraw, ImageFont
W,H=1440,3120
OUT=sys.argv[1] if len(sys.argv)>1 else 'images'
FONT='/usr/share/fonts/truetype/google-fonts/Lora-Variable.ttf'
FONTI='/usr/share/fonts/truetype/google-fonts/Lora-Italic-Variable.ttf'
def save(img,name):
    cv2.imwrite(f'{OUT}/{name}',cv2.cvtColor((np.clip(img,0,1)*255).astype(np.uint8),cv2.COLOR_RGB2BGR),[cv2.IMWRITE_JPEG_QUALITY,93])
def grain(img,seed,amt=.025):
    g=np.random.default_rng(seed).normal(0,1,img.shape[:2]).astype(np.float32)
    return img+gaussian_filter(g,.6)[...,None]*amt
def lerp(a,b,t):
    a=np.array(a,np.float32); b=np.array(b,np.float32); t=np.asarray(t,np.float32)[...,None]
    return a+(b-a)*t
y,x=np.mgrid[0:H,0:W].astype(np.float32)

def noise(rng,h,w,s):
    n=rng.normal(0,1,(h//s+3,w//s+3)).astype(np.float32)
    return cv2.resize(n,(w+3*s,h+3*s),interpolation=cv2.INTER_CUBIC)[:h,:w]
def gradient(seed,cols,name,warp=1.0,freq=4.6,tilt=1.6,curve=6.0,gamma=1.0):
    rng=np.random.default_rng(seed); h,w=780,360
    yy,xx=np.mgrid[0:h,0:w].astype(np.float32)
    f=lambda s,k:cv2.GaussianBlur(noise(rng,h,w,s),(0,0),k)
    qx=f(260,40)*90*warp; qy=f(260,40)*140*warp
    mx=xx+qx; my=yy+qy
    u=mx/w*tilt+my/h*3.4
    base=np.sin(u*freq+np.sin(my/h*curve+1.1)*1.7)+0.35*np.sin(u*1.3-mx/w*2+0.5)
    base=cv2.GaussianBlur(base.astype(np.float32),(0,0),6)
    v=(base-base.min())/(base.max()-base.min())
    v=v**gamma
    v=cv2.resize(v,(W,H),interpolation=cv2.INTER_CUBIC)
    stops=np.linspace(0,1,len(cols)); C=np.array(cols,np.float32)/255
    img=np.dstack([np.interp(v,stops,C[:,i]) for i in range(3)]).astype(np.float32)
    g=np.random.default_rng(seed+1).normal(0,1,(H,W)).astype(np.float32)
    g=cv2.GaussianBlur(g,(0,0),.6)
    img=img+g[...,None]*.075*(0.6+0.4*v[...,None])
    save(img,name)

def stars(seed,n,y0,y1,fade_top=.08):
    rng=np.random.default_rng(seed); st=np.zeros((H,W),np.float32)
    for _ in range(n):
        st[rng.integers(int(H*y0),int(H*y1)),rng.integers(0,W)]=rng.uniform(.2,1)**2
    s=gaussian_filter(st,1.0)*7
    return np.clip(s,0,1)*np.clip((y-H*y0)/(H*fade_top),0,1)

def text_layer(lines,font,size,y0,gap=1.35,color=255):
    im=Image.new('L',(W,H),0); dr=ImageDraw.Draw(im); f=ImageFont.truetype(font,size)
    yy=y0
    for ln in lines:
        if ln=='': yy+=size*gap*.6; continue
        bb=dr.textbbox((0,0),ln,font=f); tw=bb[2]-bb[0]
        assert tw<W*.86, (ln,tw)
        dr.text(((W-tw)/2-bb[0],yy),ln,font=f,fill=color); yy+=size*gap
    return np.asarray(im,np.float32)/255

# ---------- 1) fence line through moonlit snow hills ----------
def fence_snow():
    t=y/H
    img=lerp((.012,.018,.045),(.12,.16,.30),np.clip((t-.12)/.55,0,1)**1.6)
    img+=stars(1221,700,.24,.62)[...,None]*np.array([.9,.93,1])*.8
    # crescent moon
    mx,my,r=W*.70,H*.40,62
    d1=np.hypot(x-mx,y-my); d2=np.hypot(x-mx-26,y-my+14)
    moon=np.clip(r-d1,0,1)*np.clip(d2-r*.92,0,1)
    moon=gaussian_filter(moon,1.0)
    img+=(np.exp(-(d1/260)**2)*.07)[...,None]*np.array([.7,.8,1])
    img=img*(1-moon[...,None])+moon[...,None]*np.array([1,.97,.88])
    xs=np.arange(W,dtype=np.float32)
    layers=[(.66,.020,1.3,9,(.36,.41,.56)),(.72,.025,1.0,4,(.50,.55,.70)),(.80,.03,.8,17,(.66,.70,.82)),(.89,.03,.6,23,(.80,.83,.92))]
    for i,(b,a,fr,sd,col) in enumerate(layers):
        r_=np.random.default_rng(sd)
        prof=H*b+H*a*np.sin(xs/W*np.pi*fr*2+r_.uniform(0,6))+H*a*.5*np.sin(xs/W*np.pi*fr*4.3+r_.uniform(0,6))
        prof=gaussian_filter(prof,3)
        m=np.clip(y-prof[None,:]+1,0,1)
        shade=np.clip((y-prof[None,:])/(H*.08),0,1)
        c=lerp(col,np.array(col)*.78,shade)
        img=img*(1-m[...,None])+c*m[...,None]
        if i==2: prof_fence=prof
    # fence posts receding along the third hill crest, left to right, getting smaller
    im=Image.new('L',(W*2,H*2),0); dr=ImageDraw.Draw(im)
    pts=[]
    for k in range(14):
        s=k/13; px=W*(.06+.80*s**.85); sc=1.0-.72*s
        py=prof_fence[int(px)]+H*.005*sc
        hgt=170*sc; wd=max(3,13*sc)
        dr.rectangle([2*(px-wd/2),2*(py-hgt),2*(px+wd/2),2*py],fill=255)
        pts.append((px,py-hgt*.82,py-hgt*.45,sc))
    for a_,b_ in zip(pts[:-1],pts[1:]):
        for yi in (1,2):
            dr.line([(2*a_[0],2*a_[yi]),(2*b_[0],2*b_[yi])],fill=255,width=max(2,int(5*a_[3])))
    fm=np.asarray(im.resize((W,H),Image.LANCZOS),np.float32)/255
    img=img*(1-fm[...,None])+fm[...,None]*np.array([.10,.11,.17])
    # sparkle in the snow
    rng=np.random.default_rng(1222); sp=(rng.random((H,W))<.0004).astype(np.float32)*(y>H*.75)
    img+=gaussian_filter(sp,.8)[...,None]*1.6
    img=grain(img,1223,.014)
    save(np.clip(img,0,1),'fence-line-snow.jpg')

# ---------- 3) crescent moon and one star on true black ----------
def crescent_star():
    img=np.zeros((H,W,3),np.float32)
    mx,my,r=W*.48,H*.55,260
    d1=np.hypot(x-mx,y-my); d2=np.hypot(x-mx-120,y-my+70)
    lit=np.clip(r-d1,0,1)*np.clip(d2-r*.95,0,1)
    lit=gaussian_filter(lit,1.2)
    # subtle surface tone
    rng=np.random.default_rng(1231); tex=gaussian_filter(rng.normal(0,1,(H,W)),30).astype(np.float32)
    col=np.array([.98,.90,.70])*(0.95+tex[...,None]*1.2)
    glow=gaussian_filter(lit,25)*.6+gaussian_filter(lit,90)*.5
    img+=glow[...,None]*np.array([1,.72,.35])*.55
    img=img*(1-lit[...,None])+col*lit[...,None]
    # earthshine: faint dark disc
    disc=np.clip(r-d1,0,1)*(1-lit)
    img+=disc[...,None]*np.array([.03,.035,.05])
    # one star
    sx,sy=W*.74,H*.43
    ds=np.hypot(x-sx,y-sy)
    star=np.exp(-(ds/5)**2)+np.exp(-(ds/30)**2)*.18
    spike=(np.exp(-((x-sx)/2.2)**2)*np.exp(-((y-sy)/60)**2)+np.exp(-((y-sy)/2.2)**2)*np.exp(-((x-sx)/60)**2))*.5
    img+=(star+spike)[...,None]*np.array([1,.95,.85])
    img=grain(np.clip(img,0,1),1232,.006)
    save(np.clip(img,0,1),'crescent-star-black.jpg')

# ---------- 5) own quote: the light comes back ----------
def light_returns():
    t=y/H
    img=lerp((.03,.06,.10),(.07,.17,.22),np.clip((t-.2)/.7,0,1))
    # low warm glow near the bottom, like a sun just under the horizon
    g=np.exp(-((x-W*.5)/(W*.7))**2-((y-H*1.02)/(H*.22))**2)
    img+=g[...,None]*np.array([.85,.55,.30])*.55
    tl=text_layer(['the light comes back','a little each day.'],FONTI,96,H*.43,gap=1.4)
    img=img*(1-tl[...,None])+tl[...,None]*np.array([.96,.92,.84])
    # short warm line
    ln=(np.abs(y-H*.555)<2.5)&(np.abs(x-W*.5)<60)
    img[ln]=np.array([.95,.72,.42])
    img=grain(img,1251,.014)
    save(np.clip(img,0,1),'light-comes-back.jpg')

# ---------- 6) John 1:5 KJV over dawn glow behind dark hills ----------
def john_1_5():
    t=y/H
    img=lerp((.01,.015,.04),(.06,.08,.18),np.clip((t-.15)/.55,0,1)**1.5)
    glow=np.exp(-((x-W*.5)/(W*.55))**2-((y-H*.80)/(H*.13))**2)
    img+=glow[...,None]*np.array([.95,.62,.35])*.6
    img+=stars(1261,350,.25,.55)[...,None]*.6
    xs=np.arange(W,dtype=np.float32)
    for b,a,sd,col in [(.79,.03,31,(.05,.05,.10)),(.85,.025,47,(.02,.02,.045))]:
        r_=np.random.default_rng(sd)
        prof=H*b+H*a*np.sin(xs/W*np.pi*1.6+r_.uniform(0,6))+H*a*.4*np.sin(xs/W*np.pi*4.7+r_.uniform(0,6))
        m=np.clip(y-gaussian_filter(prof,3)[None,:]+1,0,1)
        img=img*(1-m[...,None])+m[...,None]*np.array(col)
    tl=text_layer(['And the light','shineth in darkness;','and the darkness','comprehended it not.'],FONT,80,H*.36,gap=1.42)
    ref=text_layer(['John 1:5'],FONTI,56,H*.36+80*1.42*4+50)
    img=img*(1-tl[...,None])+tl[...,None]*np.array([.96,.93,.86])
    img=img*(1-ref[...,None])+ref[...,None]*np.array([.92,.74,.50])
    img=grain(img,1262,.014)
    save(np.clip(img,0,1),'light-shineth-john-1-5.jpg')

if __name__=='__main__':
    which=sys.argv[2:] or ['all']
    if 'all' in which or 'fence' in which: fence_snow()
    if 'all' in which or 'grad1' in which:
        gradient(1302,[(40,14,42),(104,38,78),(190,92,104),(244,160,122),(252,220,186)],'grain-peach-plum.jpg',warp=1.0,freq=4.4,tilt=1.6,curve=5.8)
    if 'all' in which or 'cres' in which: crescent_star()
    if 'all' in which or 'grad2' in which:
        gradient(1334,[(4,6,16),(14,24,58),(40,62,112),(150,166,196),(222,228,238)],'grain-navy-silver.jpg',warp=1.0,freq=4.6,tilt=1.6,curve=6.0,gamma=1.5)
    if 'all' in which or 'quote' in which: light_returns()
    if 'all' in which or 'john' in which: john_1_5()
