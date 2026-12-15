# Batch 5 (15-18 Dec): morning-fog-water (light landscape), comet-on-black (AMOLED),
# a-small-light-is-enough (quote), moonlit-peak (minimal landscape), chrome-ring (Y2K)
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter as G, gaussian_filter1d as G1, distance_transform_edt as EDT
W,H=1440,3120
Y,X=np.mgrid[0:H,0:W].astype('float32')

def save(a,name,seed=0,g=.005,black=True):
    rng=np.random.default_rng(seed)
    a=np.clip(a,0,1)
    z=rng.normal(0,g,a.shape[:2]+(1,))
    if black: z=z*np.clip(a.max(2,keepdims=True)*10,0,1)
    Image.fromarray((np.clip(a+z,0,1)*255+.5).astype('uint8')).save('images/'+name,quality=93)

def star_field(a,rng,n,y0,y1,maxb=.5):
    for _ in range(n):
        x,y=rng.random()*W,(y0+rng.random()*(y1-y0))*H; b=rng.random()**3*maxb+.03
        s=np.s_[max(int(y)-4,0):int(y)+5,max(int(x)-4,0):int(x)+5]
        a[s]+=(np.exp(-((X[s]-x)**2+(Y[s]-y)**2)/1.1)*b)[...,None]
    return a

# ---------- A. morning fog over still water (light) ----------
def fog():
    rng=np.random.default_rng(1601)
    t=Y/H
    top=np.array([.80,.83,.86]); mid=np.array([.90,.90,.89]); warm=np.array([.96,.92,.86])
    k=np.clip((t-.15)/.45,0,1)[...,None]
    a=top*(1-k)+mid*k
    a+=(np.exp(-((Y-H*.52)/(H*.10))**2)*np.exp(-((X-W*.40)/(W*.7))**2)*.6)[...,None]*(warm-mid)
    # pale sun disc in the mist
    ds=np.hypot(X-W*.40,Y-H*.47)
    a+=(np.clip(1-ds/95,0,1)**.6*.05+np.exp(-ds/240)*.05)[...,None]*np.array([1,.96,.88])
    hz=float(int(H*.585))
    xs=np.arange(W,dtype='float32')
    # distant tree line: irregular little spires, very soft
    n=G1(rng.random(W).astype('float32'),3)*1.0+G1(rng.random(W).astype('float32'),18)*1.8
    spires=np.zeros(W,'float32')
    for _ in range(140):
        cx=rng.random()*W; h=14+rng.random()**2*40; w=h*.32+4
        spires=np.maximum(spires,np.clip(h*(1-np.abs(xs-cx)/w),0,None))
    tl=hz-(16+n*14+spires)
    for depth,off,col,bl in [(0,-30,np.array([.74,.76,.78]),4.0),(1,0,np.array([.50,.53,.56]),1.8)]:
        top_edge=tl+off+depth*0
        m=np.clip((Y-top_edge[None,:])/1.5,0,1)*(Y<hz)
        m=G(m.astype('float32'),bl)
        a=a*(1-m[...,None]*.85)+m[...,None]*.85*col
    # water: mirrored, softer, with fine horizontal ripples
    rows=int(H-hz); src=a[int(hz)-rows if int(hz)-rows>0 else 0:int(hz)][::-1]
    refl=np.zeros((rows,W,3),'float32'); refl[:len(src)]=src; refl[len(src):]=src[-1]
    refl=G(refl,(7,2.5,0))
    rip=G(rng.normal(0,1,(rows,W)).astype('float32'),(.8,40)); rip=rip/rip.std()
    rf=np.arange(rows)[:,None]/rows
    refl=refl*(1+rip[...,None]*.012*(1+rf[...,None]*3))
    water=np.array([.78,.80,.82])
    mix=np.clip(rf*1.4,0,1)[...,None]*.55
    a[int(hz):]=refl*(1-mix)+water*mix
    # low fog bank lying on the water line
    fogb=np.exp(-((Y-hz+10)/(H*.022))**2)*(.75+.25*G1(rng.random(W).astype('float32'),80)[None,:]/.5)
    a=a*(1-fogb[...,None]*.55)+fogb[...,None]*.55*np.array([.93,.93,.92])
    a=a*(1-.08*np.clip((t-.85)/.15,0,1))[...,None]
    save(a,'morning-fog-water.jpg',1601,g=.007,black=False)

# ---------- B. comet on true black ----------
def comet():
    rng=np.random.default_rng(1621)
    a=np.zeros((H,W,3),'float32')
    hx,hy=W*.66,H*.56            # head
    ang=np.deg2rad(-118)          # tail points up-left
    ux,uy=np.cos(ang),np.sin(ang)
    dx,dy=X-hx,Y-hy
    along=dx*ux+dy*uy; perp=-dx*uy+dy*ux
    L=H*.34
    s=np.clip(along/L,0,1.2)
    # dust tail: widening, curved, warm
    curve=perp-(np.clip(along,0,None)/L)**2*90
    wid=6+s*150
    dust=np.exp(-(curve/wid)**2)*np.exp(-s*2.4)*(along>0)
    # ion tail: straight, narrow, blue, with fine streaks
    streak=G1(rng.random(400).astype('float32'),2); streak=(streak-streak.min())/(streak.max()-streak.min())
    pidx=np.clip(((perp+200)/400*399).astype(int),0,399)
    ion=np.exp(-(perp/(3+s*55))**2)*np.exp(-s*1.5)*(along>0)*(.55+.45*streak[pidx])
    a+=dust[...,None]*np.array([1.0,.86,.66])*.55
    a+=ion[...,None]*np.array([.45,.70,1.0])*.60
    # coma and nucleus
    r=np.hypot(dx,dy)
    a+=(np.exp(-r/60)*.55+np.exp(-(r/9)**2)*1.2+np.exp(-r/220)*.08)[...,None]*np.array([.85,.95,1.0])
    # keep clock zone dark
    a*=np.clip((Y-H*.20)/(H*.10),0,1)[...,None]*.9+.1*np.clip((Y-H*.20)/(H*.10),0,1)[...,None]
    a=star_field(a,rng,90,.28,.92,.45)
    save(a,'comet-on-black.jpg',1621)

# ---------- C. quote: a small light is enough ----------
def quote():
    a=np.zeros((H,W,3),'float32')
    cx,cy=W/2,H*.47
    r=np.hypot(X-cx,Y-cy)
    warm=np.array([1.0,.74,.42])
    a+=(np.exp(-(r/7)**2)*1.0)[...,None]*np.array([1,.95,.86])
    a+=(np.exp(-r/38)*.45+np.exp(-r/160)*.10+np.exp(-r/520)*.035)[...,None]*warm
    im=Image.fromarray((np.clip(a,0,1)*255).astype('uint8'))
    d=ImageDraw.Draw(im)
    f=ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-Light.otf',70)
    for i,t in enumerate(['a small light','is enough.']):
        d.text((W/2,H*.575+i*92),t,font=f,fill=(226,220,210),anchor='mm')
    a=np.asarray(im).astype('float32')/255
    save(a,'a-small-light-is-enough.jpg',1701)

# ---------- D. moonlit peak ----------
def peak():
    rng=np.random.default_rng(1722)
    t=Y/H
    top=np.array([.006,.010,.026]); low=np.array([.06,.09,.18])
    k=np.clip((t-.25)/.40,0,1)[...,None]**1.3
    a=top*(1-k)+low*k
    mx,my=W*.74,H*.335
    dm=np.hypot(X-mx,Y-my)
    a+=(np.clip((52-dm)/1.5,0,1)*.90)[...,None]*np.array([.96,.96,.92])
    a+=(np.exp(-np.clip(dm-52,0,None)/60)*.10+np.exp(-dm/380)*.05)[...,None]*np.array([.7,.8,1])
    a=star_field(a,rng,60,.27,.52,.35)
    xs=np.arange(W,dtype='float32')
    def frac(n,octs):
        v=np.zeros(n,'float32')
        for sig,amp in octs: v+=G1(rng.normal(0,1,n).astype('float32'),sig)*amp
        return v
    def range_layer(a,px,pk,sl,sr,octs,dark,litc,snowc,seed_split,far):
        ridge=np.where(xs<px,pk+(px-xs)*sl,pk+(xs-px)*sr)+frac(W,octs)*np.clip(np.abs(xs-px)/120,.15,1)
        m=np.clip((Y-ridge[None,:])/1.3+.5,0,1)
        # crest line wanders down the face; right of it is moonlit
        rows=np.arange(H,dtype='float32')
        split=px+(rows-pk)*.18+G1(rng.normal(0,1,H).astype('float32'),25)*60
        face=np.clip((X-split[:,None])/14+.5,0,1)
        depth=np.clip(Y-ridge[None,:],0,None)
        # gullies streak down-slope: noise stretched diagonally
        nz=G(rng.normal(0,1,(H//2,W//2)).astype('float32'),(3,.9))+.6*G(rng.normal(0,1,(H//2,W//2)).astype('float32'),(14,5))
        nz=np.kron(nz,np.ones((2,2),'float32'))[:H,:W]; nz=nz/nz.std()
        gully=np.clip(.60+.18*nz,0,1)
        snow=np.exp(-depth/(H*.06))*np.clip(1-(Y-pk)/(H*.24),0,1)
        base=dark[None,None,:]*(1-face[...,None])+litc[None,None,:]*face[...,None]
        sn=(snow*gully*(.30+.70*face))[...,None]*snowc
        col=base+sn
        col=col*(1-far)+far*np.array([.06,.09,.18])
        return a*(1-m[...,None])+col*m[...,None]
    # far range, hazy
    a=range_layer(a,W*.15,H*.56,.5,.55,[(5,10),(25,30)],np.array([.03,.04,.07]),np.array([.07,.09,.15]),np.array([.35,.40,.55]),1,.45)
    # main peak
    a=range_layer(a,W*.46,H*.455,.95,.80,[(3,8),(12,22),(50,40)],np.array([.025,.032,.060]),np.array([.09,.12,.19]),np.array([.72,.80,.95]),2,0)
    fr=H*.80-np.sin(xs/W*np.pi*1.4+.6)*H*.03-G1(rng.normal(0,1,W).astype('float32'),12)*10
    m2=np.clip((Y-fr[None,:])/1.3+.5,0,1)
    a+=(np.exp(-((Y-H*.77)/70)**2)*.04)[...,None]*np.array([.6,.7,1])
    a=a*(1-m2[...,None])+m2[...,None]*np.array([.008,.010,.018])
    save(a,'moonlit-peak.jpg',1722)

# ---------- E. chrome ring (Y2K) ----------
def ring():
    rng=np.random.default_rng(1801)
    S=1100; yy,xx=np.mgrid[-1:1:S*1j,-1:1:S*1j]
    rr=np.hypot(xx,yy)
    R0,tw=.62,.20
    mask=np.abs(rr-R0)<tw
    dd=np.clip(tw-np.abs(rr-R0),0,None)/tw        # 0 at edge, 1 at tube centre
    hgt=np.sqrt(np.clip(1-(1-dd)**2,0,1))
    hgt=G(hgt*mask,2)
    gy,gx=np.gradient(hgt*120)
    nz=1/np.sqrt(gx**2+gy**2+1); nx,ny=-gx*nz,-gy*nz
    # environment: chrome horizon bands, slight iridescence
    e=ny*.9+nx*.25
    xp=[-1,-.6,-.3,-.08,0,.06,.25,.5,.8,1]
    lum=np.interp(e,xp,[.95,.70,.30,.08,.55,.98,.55,.25,.65,.9])
    hue=np.stack([np.interp(e,xp,[.75,.70,.45,.10,.70,1,.80,.55,.85,.95]),
                  np.interp(e,xp,[.85,.80,.55,.12,.72,1,.75,.50,.78,.95]),
                  np.interp(e,xp,[1.0,1.0,.85,.22,.95,1,.95,.80,1.0,1.0])],2)
    col=hue*lum[...,None]
    irid=.5+.5*np.sin(np.arctan2(yy,xx)*2+e*4)
    col=col*(1-.10*irid[...,None])+.10*irid[...,None]*np.array([.85,.70,1.0])
    spec=np.exp(-((nx-.35)**2+(ny+.55)**2)/.01)
    col+=spec[...,None]*.8
    alpha=G(mask.astype('float32'),1.2)
    # canvas
    a=np.zeros((H,W,3),'float32')
    t=Y/H
    a+=(np.exp(-np.hypot((X-W/2)/(W*.55),(Y-H*.55)/(H*.30))**2*1.6)*.22)[...,None]*np.array([.20,.10,.55])
    a+=np.array([.004,.004,.012])
    oy=int(H*.55-S/2); ox=int(W/2-S/2)
    sl=np.s_[oy:oy+S,ox:ox+S]
    # soft glow/shadow under ring
    glow=G(alpha,40)
    a[sl]+=glow[...,None]*np.array([.25,.20,.55])*.35
    a[sl]=a[sl]*(1-alpha[...,None])+np.clip(col,0,1.2)*alpha[...,None]
    # two tiny sparkles
    for (sx,sy,sz) in [(W*.80,H*.40,1.0),(W*.22,H*.71,.6)]:
        d=np.hypot(X-sx,Y-sy)
        cross=np.exp(-np.abs(X-sx)/2.5)*np.exp(-np.abs(Y-sy)/(40*sz))+np.exp(-np.abs(Y-sy)/2.5)*np.exp(-np.abs(X-sx)/(40*sz))
        a+=(cross*.9+np.exp(-d/6)*.6)[...,None]*sz*np.array([.9,.92,1])
    save(a,'chrome-ring.jpg',1801)

if __name__=='__main__':
    import sys
    fns={'fog':fog,'comet':comet,'quote':quote,'peak':peak,'ring':ring}
    for k in (sys.argv[1:] or fns): fns[k]()
