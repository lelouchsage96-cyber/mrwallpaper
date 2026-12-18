# Batch 10 (18 Dec 2026 evening run): misty pine ridges + crescent, emerald AMOLED grain,
# glass ornament on black, rose-gold grain, own quote, Psalm 119:105 lamp path (KJV)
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

# ---------- grain gradient (from grain_gradients.py, with freq/angle controls) ----------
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

# ---------- 1) misty pine ridges under a crescent moon ----------
def pine_ridges():
    t=y/H
    sky=lerp((.015,.02,.05),(.10,.15,.30),np.clip(t/0.62,0,1)**1.6)
    img=sky.copy()
    # crescent moon
    mx_,my_,r=W*.68,H*.34,62
    d1=np.hypot(x-mx_,y-my_); d2=np.hypot(x-mx_-26,y-my_+14)
    moon=np.clip(r-d1+1,0,1)*np.clip(d2-r+1,0,1)
    glow=np.exp(-(d1/260)**2)*.10
    img+=glow[...,None]*np.array([.6,.7,1])
    img=img*(1-moon[...,None])+moon[...,None]*np.array([.96,.94,.86])
    # few stars
    rng=np.random.default_rng(1019); st=np.zeros((H,W),np.float32)
    for _ in range(170):
        sx,sy=rng.integers(0,W),rng.integers(0,int(H*.6))
        st[sy,sx]=rng.uniform(.2,1)*(0.4+0.6*(sy>H*.25))
    img+=np.clip(gaussian_filter(st,1.0)*5,0,1)[...,None]*np.array([.8,.85,1])
    # ridges of pines, back to front
    layers=[(.60,(.16,.21,.36),.55,26),(.66,(.11,.15,.27),.70,34),(.73,(.07,.10,.19),.85,44),(.82,(.035,.05,.10),1.0,60)]
    for k,(base,col,fog,tree) in enumerate(layers):
        rng=np.random.default_rng(300+k)
        xs=np.arange(W,dtype=np.float32)
        ridge=H*base+np.sin(xs/W*np.pi*rng.uniform(1.2,2.2)+rng.uniform(0,6))*H*.022+np.sin(xs/W*np.pi*rng.uniform(3,5)+rng.uniform(0,6))*H*.008
        top=ridge.copy()
        # pine silhouettes: triangles along ridge
        px=0.
        while px<W:
            ht=tree*rng.uniform(1.4,3.0); wd=ht*rng.uniform(.28,.36)
            i0=int(max(0,px-wd)); i1=int(min(W,px+wd))
            xx=np.arange(i0,i1)
            tip=ridge[min(W-1,int(px))]-ht
            prof=tip+np.abs(xx-px)/wd*ht
            # little jagged tiers
            prof+=np.abs(np.sin((xx-px)*0.0+0))*0
            top[i0:i1]=np.minimum(top[i0:i1],prof)
            px+=wd*rng.uniform(.7,1.3)
        top=gaussian_filter(top,.8)
        mask=np.clip(y-top[None,:]+1,0,1)
        # mist at the foot of each ridge
        depth=np.clip((y-top[None,:])/(H*.08),0,1)
        c=np.array(col,np.float32)
        layer=c[None,None,:]*(1+ (1-depth[...,None])*0.0) + (np.array([.32,.38,.55])*(depth[...,None])*.18*(1-fog))
        img=img*(1-mask[...,None])+layer*mask[...,None]
        # fog band above next layer
        fogband=np.exp(-((y-(ridge[None,:]+H*.035))/(H*.022))**2)*.09*(1.1-fog)
        img+=fogband[...,None]*np.array([.45,.52,.70])
    img=grain(img,1020,.018)
    save(np.clip(img,0,1),'pine-ridges-crescent.jpg')

# ---------- 3) glass ornament on black ----------
def ornament():
    img=np.zeros((H,W,3),np.float32)
    cx,cy,R=W*.5,H*.58,230.
    # thread
    th=np.exp(-((x-cx)/1.4)**2)*((y>H*.30)&(y<cy-R-40))*.35
    img+=th[...,None]*np.array([.8,.7,.5])
    # cap
    cap=((np.abs(x-cx)<34)&(y>cy-R-46)&(y<cy-R+8)).astype(np.float32)
    capshade=.45+.35*np.cos((x-cx)/34*1.4)
    img=img*(1-cap[...,None])+cap[...,None]*np.array([.75,.60,.32])*capshade[...,None]
    loop=np.exp(-((np.hypot(x-cx,y-(cy-R-58))-14)/2.5)**2)*.7
    img+=loop[...,None]*np.array([.75,.6,.35])
    # sphere
    dx,dy=x-cx,y-cy; d=np.hypot(dx,dy); inside=np.clip(R-d+1,0,1)
    nz=np.sqrt(np.clip(1-(d/R)**2,0,1)); nx,ny=dx/R,dy/R
    L=np.array([-.5,-.55,.67]); L/=np.linalg.norm(L)
    lam=np.clip(nx*L[0]+ny*L[1]+nz*L[2],0,1)
    base=np.array([.55,.07,.12])  # deep wine glass
    body=base*(0.08+0.95*lam[...,None]**1.4)
    fres=(1-nz)**3
    body+=fres[...,None]*np.array([.55,.25,.20])*.6
    spec=np.exp(-((nx+.38)**2+(ny+.42)**2)/0.012)*.95+np.exp(-((nx-.42)**2+(ny-.48)**2)/0.03)*.12
    body+=spec[...,None]*np.array([1,.95,.9])
    # thin gold band
    band=np.exp(-((ny-.05+0.03*nx)/0.035)**2)*np.clip(nz*1.2,0,1)
    body=body*(1-band[...,None]*.85)+band[...,None]*np.array([.85,.66,.30])*(0.25+0.9*lam[...,None])
    img=img*(1-inside[...,None])+body*inside[...,None]
    # soft warm reflection glow on black around it
    halo=np.exp(-((d-R)/90)**2)*(d>R)*.05
    img+=halo[...,None]*np.array([.8,.3,.25])
    img=grain(img,1030,.012)
    save(np.clip(img,0,1),'wine-ornament-black.jpg')

# ---------- text helper ----------
def draw_text_center(img,lines,font,cy,fill,spacing=1.35):
    pil=Image.fromarray((np.clip(img,0,1)*255).astype(np.uint8)); d=ImageDraw.Draw(pil)
    hs=[d.textbbox((0,0),l,font=font) for l in lines]
    lh=max(b[3]-b[1] for b in hs)*spacing
    y0=cy-lh*len(lines)/2
    for i,l in enumerate(lines):
        b=d.textbbox((0,0),l,font=font); w=b[2]-b[0]
        assert w<W-200, l
        d.text(((W-w)/2-b[0],y0+i*lh),l,font=font,fill=fill)
    return np.asarray(pil).astype(np.float32)/255

# ---------- 5) own quote ----------
def quote():
    t=y/H
    img=lerp((.07,.08,.17),(.14,.12,.24),t)
    glow=np.exp(-(((x-W*.5)/700)**2+((y-H*.58)/900)**2))*.05
    img+=glow[...,None]*np.array([.9,.7,.6])
    img=grain(img,1050,.018)
    f=ImageFont.truetype(FONTI,92)
    img=draw_text_center(img,['keep a little light','for yourself.'],f,H*.55,(238,226,204))
    # small warm dot
    dd=np.hypot(x-W*.5,y-H*.65)
    img+=(np.exp(-(dd/7)**2)*.9+np.exp(-(dd/40)**2)*.12)[...,None]*np.array([1,.78,.45])
    save(np.clip(img,0,1),'keep-a-little-light.jpg')

# ---------- 6) Psalm 119:105 lamp and path ----------
def lamp_path():
    t=y/H
    img=lerp((.01,.012,.03),(.04,.05,.10),t)
    # path: perspective strip narrowing to horizon at H*.70
    hz=H*.70; vx=W*.5
    k=np.clip((y-hz)/(H-hz),0,1)
    half=8+k*560
    curve=np.sin(k*2.2)*-120*k
    onpath=np.clip(half-np.abs(x-vx-curve)+1,0,1)*(y>hz)
    lit=np.exp(-((y-(hz+H*.06))/(H*.12))**2)*.0+np.clip(1-k*.75,0,1)
    pathcol=np.array([.95,.75,.42])*(0.025+0.30*lit[...,None]**3)
    # stones texture
    stones=gaussian_filter(np.random.default_rng(1061).normal(0,1,(H,W)).astype(np.float32),3)*.25
    pathcol=pathcol*(1+stones[...,None])
    img=img*(1-onpath[...,None])+pathcol*onpath[...,None]
    # ground glow around lamp
    lx,ly=W*.5,H*.665
    dl=np.hypot(x-lx,(y-ly)*1.4)
    img+=(np.exp(-(dl/380)**2)*.16)[...,None]*np.array([1,.72,.38])
    # lantern: small body
    body=((np.abs(x-lx)<26)&(y>ly-70)&(y<ly)).astype(np.float32)
    flame=np.exp(-(((x-lx)/10)**2+((y-(ly-34))/20)**2))
    img=img*(1-body[...,None]*.6)+body[...,None]*np.array([1,.80,.45])*.55
    img+=flame[...,None]*np.array([1,.9,.65])
    frame=((np.abs(np.abs(x-lx)-26)<3)&(y>ly-74)&(y<ly+2))|((np.abs(x-lx)<34)&(np.abs(y-(ly-76))<4))|((np.abs(x-lx)<32)&(np.abs(y-(ly+3))<4))
    img=np.where(frame[...,None],np.array([.10,.08,.06]),img)
    hook=np.exp(-((np.hypot(x-lx,y-(ly-92))-12)/2.2)**2)*.5
    img+=hook[...,None]*np.array([.4,.32,.2])
    img+=(np.exp(-(np.hypot(x-lx,y-(ly-34))/120)**2)*.18)[...,None]*np.array([1,.75,.4])
    img=grain(img,1062,.014)
    f=ImageFont.truetype(FONTI,74); f2=ImageFont.truetype(FONT,40)
    img=draw_text_center(img,['Thy word is a lamp unto my feet,','and a light unto my path.'],f,H*.43,(236,222,196))
    img=draw_text_center(img,['PSALM 119:105'],f2,H*.50,(200,170,120))
    save(np.clip(img,0,1),'lamp-unto-my-feet.jpg')

if __name__=='__main__':
    which=sys.argv[2:] or ['all']
    if 'all' in which or 'pines' in which: pine_ridges()
    if 'all' in which or 'grad' in which:
        gradient(1123,[(2,8,6),(6,46,34),(22,110,80),(120,196,150)],'grain-emerald-amoled.jpg',warp=.9,freq=4.2,tilt=2.0,curve=6.4,gamma=1.4)
        gradient(1177,[(88,44,52),(196,120,112),(236,184,160),(250,232,214)],'grain-rose-gold.jpg',warp=.95,freq=4.0,tilt=2.1,curve=6.8)
    if 'all' in which or 'orn' in which: ornament()
    if 'all' in which or 'quote' in which: quote()
    if 'all' in which or 'lamp' in which: lamp_path()
