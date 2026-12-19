# Batch 11 (19 Dec 2026 morning run): desert tent under the Milky Way, frosted fern on black, dusk-violet grain gradient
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


# ---------- 1) lit tent under the Milky Way over dark desert mesas ----------
def tent_milkyway():
    t=y/H
    img=lerp((.005,.008,.025),(.06,.07,.16),np.clip((t-.1)/.62,0,1)**1.8)
    # Milky Way: soft diagonal band rising from lower left toward upper right, fading out before the clock area
    ang=np.deg2rad(-64); cx,cy=W*.5,H*.52
    d=(x-cx)*np.sin(ang)-(y-cy)*np.cos(ang)
    along=(x-cx)*np.cos(ang)+(y-cy)*np.sin(ang)
    rng=np.random.default_rng(1191)
    n1=gaussian_filter(rng.normal(0,1,(H//8,W//8)),6); n1=cv2.resize(n1.astype(np.float32),(W,H))
    n2=gaussian_filter(rng.normal(0,1,(H//4,W//4)),2.5); n2=cv2.resize(n2.astype(np.float32),(W,H))
    band=np.exp(-(d/(W*.17+ n1*60))**2)
    fade=np.clip((y-H*.27)/(H*.18),0,1)
    core=np.exp(-(d/(W*.06))**2)*np.clip(1+n2*1.4,0,2)
    dust=np.clip(-n2*1.2,0,1)*np.exp(-(d/(W*.05))**2)
    mw=(band*.11*(1+n1*.6)+core*.07)*(1-dust*.7)*fade
    img+=mw[...,None]*np.array([.75,.78,1.0])
    img+=(core*fade*.03)[...,None]*np.array([1,.8,.6])
    # stars, denser in the band
    st=np.zeros((H,W),np.float32)
    for _ in range(2600):
        sx,sy=rng.integers(0,W),rng.integers(int(H*.22),int(H*.74))
        if rng.random()<.55+.45*band[sy,sx]: st[sy,sx]=rng.uniform(.15,1)**2*min(1,(sy-H*.22)/(H*.10))
    big=np.zeros((H,W),np.float32)
    for _ in range(40):
        sx,sy=rng.integers(0,W),rng.integers(int(H*.28),int(H*.70)); big[sy,sx]=rng.uniform(.6,1)
    stars=(gaussian_filter(st,.9)*6+gaussian_filter(big,2.0)*40)*np.clip((y-H*.24)/(H*.08),0,1)
    img+=np.clip(stars,0,1)[...,None]*np.array([.92,.94,1])
    # mesas (flat tops), two layers
    xs=np.arange(W,dtype=np.float32)
    def mesa(base,seed,height):
        r=np.random.default_rng(seed); prof=np.full(W,H*base,np.float32)
        for _ in range(3):
            c=r.uniform(-.1,1.1)*W; hw=r.uniform(.12,.3)*W; hh=height*r.uniform(.6,1)
            sl=r.uniform(.03,.06)*W
            m=np.clip((hw-np.abs(xs-c))/sl,0,1)
            prof=np.minimum(prof,H*base-m*hh)
        return gaussian_filter(prof,2)
    far=mesa(.745,77,H*.06); near=mesa(.80,91,H*.035)
    m1=np.clip(y-far[None,:]+1,0,1); img=img*(1-m1[...,None])+m1[...,None]*np.array([.05,.045,.075])
    # haze at horizon
    img+=(np.exp(-((y-H*.745)/(H*.03))**2)*.05)[...,None]*np.array([.5,.45,.7])*(1-m1[...,None]*.6)
    m2=np.clip(y-near[None,:]+1,0,1); img=img*(1-m2[...,None])+m2[...,None]*np.array([.022,.018,.03])
    # tent: small glowing A-frame on the near ground
    tx,ty,tw,th=W*.36,H*.865,95,88
    ins=(y<ty)&(y>ty-th)&(np.abs(x-tx)<(y-(ty-th))/th*tw)
    tent=gaussian_filter(ins.astype(np.float32),1.2)
    shade=np.clip(1-(np.abs(x-tx)/tw),0,1)
    tcol=lerp((.95,.55,.20),(1,.82,.50),shade*np.clip((y-(ty-th))/th,0,1))
    glow=np.exp(-(np.hypot(x-tx,(y-ty+th*.4)*1.3)/170)**2)*.35
    img+=glow[...,None]*np.array([1,.6,.25])*m2[...,None]
    img=img*(1-tent[...,None])+tcol*tent[...,None]
    door=((y<ty)&(y>ty-th*.55)&(np.abs(x-tx)<(y-(ty-th*.55))/(th*.55)*tw*.22)).astype(np.float32)
    dm=gaussian_filter(door,1)[...,None]; img=img*(1-dm)+dm*np.array([.55,.24,.07])
    img=grain(img,1192,.016)
    save(np.clip(img,0,1),'tent-milky-way.jpg')

# ---------- 2) frosted fern frond on true black ----------
def fern():
    canvas=np.zeros((H,W),np.float32)
    S=2; im=Image.new('L',(W*S,H*S),0); dr=ImageDraw.Draw(im)
    def curve_pts(x0,y0,length,a0,bend,n):
        pts=[(x0,y0)]; a=a0
        for i in range(n):
            a+=bend; x0+=np.cos(a)*length/n; y0+=np.sin(a)*length/n; pts.append((x0,y0))
        return pts
    stem=curve_pts(W*.66*S,H*.90*S,H*.56*S,np.deg2rad(-104),np.deg2rad(.16),140)
    L=len(stem)
    for i in range(L-1):
        wdt=max(1,int((1-i/L)*7*S)+1)
        dr.line([stem[i],stem[i+1]],fill=235,width=wdt)
    for i in range(8,L-2,5):
        px,py=stem[i]; qx,qy=stem[i+1]; a=np.arctan2(qy-py,qx-px)
        tfrac=i/L; ln=(np.sin(np.pi*min(1,tfrac*1.08))**.7)*H*.085*S*(1-tfrac*.3)+6*S
        for side in (-1,1):
            pin=curve_pts(px,py,ln,a+side*np.deg2rad(58),-side*np.deg2rad(.9),30)
            for k in range(len(pin)-1):
                wdt=max(1,int((1-k/len(pin))*3.2*S))
                dr.line([pin[k],pin[k+1]],fill=210,width=wdt)
            # leaflets along the pinna
            for k in range(4,len(pin)-3,4):
                lx,ly=pin[k]; nx,ny=pin[k+1]; b=np.arctan2(ny-ly,nx-lx)
                ll=ln*.13*(1-k/len(pin))+2*S
                for s2 in (-1,1):
                    ex=lx+np.cos(b+s2*.75)*ll; ey=ly+np.sin(b+s2*.75)*ll
                    dr.line([(lx,ly),(ex,ey)],fill=170,width=max(1,int(1.6*S)))
    a=np.asarray(im.resize((W,H),Image.LANCZOS),np.float32)/255
    glow=gaussian_filter(a,10)*1.2+gaussian_filter(a,40)*1.0
    img=a[...,None]*np.array([.86,.93,1.0])+glow[...,None]*np.array([.30,.55,.85])
    # fine frost sparkle on the frond
    rng=np.random.default_rng(1201); sp=(rng.random((H,W))<.004).astype(np.float32)*a
    img+=gaussian_filter(sp,1.0)[...,None]*3*np.array([.9,.95,1])
    img=np.clip(img,0,1)
    img=grain(img,1202,.008)
    save(np.clip(img,0,1),'frost-fern-black.jpg')

if __name__=='__main__':
    which=sys.argv[2:] or ['all']
    if 'all' in which or 'tent' in which: tent_milkyway()
    if 'all' in which or 'fern' in which: fern()
    if 'all' in which or 'grad' in which:
        gradient(1213,[(24,14,52),(72,42,118),(168,98,150),(246,170,140),(252,222,196)],'grain-dusk-violet.jpg',warp=1.05,freq=3.8,tilt=1.4,curve=5.4,gamma=1.1)
