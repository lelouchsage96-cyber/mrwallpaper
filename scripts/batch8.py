# Batch 8 (18 Dec): icy-lake-moonrise (night landscape, from blue-hour-snow + moon/lone subject trend),
# grain-glacier + grain-sapphire (grainy silk gradients: icy silver-blue; deep jewel AMOLED-friendly),
# snowflake-on-black (AMOLED single glowing object, from eclipse/comet + minimal snowy winter trend),
# end-softly (own short quote on deep plum), glory-luke-2-14 (KJV Luke 2:14 under one bright star)
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter as G, gaussian_filter1d as G1
W,H=1440,3120
Y,X=np.mgrid[0:H,0:W].astype('float32')
FONT='/usr/share/fonts/truetype/google-fonts/Lora-Variable.ttf'
FONTI='/usr/share/fonts/truetype/google-fonts/Lora-Italic-Variable.ttf'

def save(a,name,seed=0,g=.006):
    rng=np.random.default_rng(seed); a=np.clip(a,0,1)
    z=rng.normal(0,g,a.shape[:2]+(1,))*np.clip(a.max(2,keepdims=True)*10,0,1)
    Image.fromarray((np.clip(a+z,0,1)*255+.5).astype('uint8')).save('images/'+name,quality=93)

def sky(top,mid,low,split=.66):
    t=Y/H; k=np.clip(t/split,0,1)[...,None]
    return np.array(top)*(1-k)**2+np.array(mid)*2*k*(1-k)+np.array(low)*k**2

def stars(a,rng,n,y0,y1,maxb=.7):
    for _ in range(n):
        x,y=rng.random()*W,(y0+rng.random()*(y1-y0))*H
        b=rng.random()**3*maxb+.04
        s=np.s_[max(int(y)-4,0):int(y)+5,max(int(x)-4,0):int(x)+5]
        a[s]+=(np.exp(-((X[s]-x)**2+(Y[s]-y)**2)/1.0)*b)[...,None]*np.array([.9,.95,1])
    return a

def ridge(base,amp,s1,s2,seed):
    r=np.random.default_rng(seed)
    return base+G1(r.normal(0,1,W).astype('float32'),s1)*amp+G1(r.normal(0,1,W).astype('float32'),s2)*amp*3

def icy_lake():
    rng=np.random.default_rng(1809); t=Y/H
    a=sky([.006,.010,.030],[.035,.055,.13],[.16,.20,.34],split=.60)
    a=stars(a,rng,600,.16,.52,.6)
    # moon low over the far mountains, with soft halo
    mx,my,R=W*.62,H*.505,78
    d=np.hypot(X-mx,Y-my)
    a+=(np.exp(-(d/(R*3.2))**2)*.16+np.exp(-(d/(R*9))**2)*.07)[...,None]*np.array([.75,.82,1])
    disc=np.clip(R-d+1,0,1)
    shade=1-.10*np.clip((X-mx+R*.4)/(2*R),0,1)
    a=a*(1-disc[...,None])+disc[...,None]*(np.array([.93,.94,.90])*shade[...,None])
    horizon=H*.615
    # mountains
    for base,amp,col,seed,s in [(.545,70,[.10,.13,.24],21,140),(.585,45,[.06,.08,.16],23,90)]:
        e=ridge(H*base,amp,25,s,seed); e=np.minimum(e,horizon-4)
        m=np.clip((Y-e[None,:])/1.5,0,1)*(Y<horizon)
        a=a*(1-m[...,None])+m[...,None]*np.array(col)
    # snowy caps hint on far range
    # frozen lake: mirror sky above horizon, darkened and blurred, with ice streaks
    yy=np.clip(2*horizon-Y,0,H-1).astype(int)
    lake=a[yy,np.arange(W)[None,:].repeat(H,0)]
    lake=cv2.GaussianBlur(lake.astype('float32'),(0,0),6)
    streak=G(rng.normal(0,1,(H//4,W)),(1.5,60)); streak=cv2.resize(streak.astype('float32'),(W,H))
    streak=(streak-streak.min())/(streak.max()-streak.min())
    lm=(Y>=horizon)
    ice=lake*.55+np.array([.05,.07,.12])+((streak-.5)*.05)[...,None]
    # moon glitter column on the ice
    col=np.exp(-((X-mx)/(40+(Y-horizon)*.18))**2)*np.exp(-(Y-horizon)/(H*.12))
    ice+=(col*.22*(0.5+streak))[...,None]*np.array([.8,.86,1])
    a=np.where(lm[...,None],ice,a)
    # snowy foreground bank with a few small pines
    xs=np.arange(W,dtype='float32')
    e=H*.80+np.sin(xs/W*3.1+.6)*H*.025+G1(np.random.default_rng(31).normal(0,1,W).astype('float32'),40)*10
    m=np.clip((Y-e[None,:])/1.5,0,1); depth=np.clip((Y-e[None,:])/(H*.2),0,1)
    snow=np.array([.26,.31,.46])*(1-depth[...,None]*.65)
    a=a*(1-m[...,None])+m[...,None]*snow
    sil=np.zeros((H,W),'float32')
    for px,th in [(W*.13,330),(W*.21,240),(W*.27,170),(W*.86,280),(W*.93,200)]:
        base=e[int(px)]+8
        for i in range(11):
            f=i/10; yt=base-th+f*th*.85; hw=10+f*th*.22
            tri=(Y>yt)&(Y<yt+th*.17)&(np.abs(X-px)<hw*(Y-yt)/(th*.17))
            sil=np.maximum(sil,tri.astype('float32'))
        sil=np.maximum(sil,((np.abs(X-px)<6)&(Y>base-40)&(Y<base+4)).astype('float32'))
    sil=G(sil,.8)
    a=a*(1-sil[...,None])+sil[...,None]*np.array([.012,.018,.03])
    a=a*(1-.45*np.clip((t-.88)/.12,0,1))[...,None]
    save(a,'icy-lake-moonrise.jpg',1809)

def grain(seed,cols,name,warp=1.0,f1=4.6,tilt=(1.6,3.4),f2=6.0,ph=0.4,gamt=.075):
    rng=np.random.default_rng(seed); h,w=780,360
    y,x=np.mgrid[0:h,0:w].astype(np.float32)
    def noise(s):
        n=rng.normal(0,1,(h//s+3,w//s+3)).astype(np.float32)
        return cv2.resize(n,(w+3*s,h+3*s),interpolation=cv2.INTER_CUBIC)[:h,:w]
    ff=lambda s,k:cv2.GaussianBlur(noise(s),(0,0),k)
    qx=ff(260,40)*90*warp; qy=ff(260,40)*140*warp
    mx=x+qx; my=y+qy
    u=mx/w*tilt[0]+my/h*tilt[1]
    b=np.sin(u*f1+np.sin(my/h*f2+ph)*1.9)+0.35*np.sin(u*1.1-mx/w*2.4+1.3)
    b=cv2.GaussianBlur(b.astype(np.float32),(0,0),6)
    v=(b-b.min())/(b.max()-b.min())
    v=cv2.resize(v,(W,H),interpolation=cv2.INTER_CUBIC)
    st=np.linspace(0,1,len(cols)); C=np.array(cols,np.float32)/255
    img=np.dstack([np.interp(v,st,C[:,i]) for i in range(3)]).astype(np.float32)
    g=cv2.GaussianBlur(np.random.default_rng(seed+1).normal(0,1,(H,W)).astype(np.float32),(0,0),.6)
    img=img+g[...,None]*gamt*(0.6+0.4*v[...,None])
    Image.fromarray((np.clip(img,0,1)*255+.5).astype(np.uint8)).save('images/'+name,quality=93)

def snowflake():
    a=np.zeros((H,W,3),'float32')
    cx,cy,R=W*.5,H*.56,330
    cnv=np.zeros((H,W),'float32')
    def seg(x0,y0,x1,y1,w):
        cv2.line(cnv,(int(x0*4),int(y0*4)),(int(x1*4),int(y1*4)),1.0,w,cv2.LINE_AA,shift=2)
    for k in range(6):
        th=k*np.pi/3-np.pi/2; c,s=np.cos(th),np.sin(th)
        P=lambda r,o:(cx+c*r-s*o, cy+s*r+c*o)
        seg(*P(0,0),*P(R,0),4)
        for r0,L in [(.32,.30),(.55,.26),(.76,.17)]:
            for sg in (1,-1):
                x0,y0=P(R*r0,0); x1,y1=P(R*r0+R*L*.6,sg*R*L*.8); seg(x0,y0,x1,y1,3)
        x0,y0=P(R*.18,0)
        for sg in (1,-1):
            x1,y1=P(R*.26,sg*R*.09); seg(x0,y0,x1,y1,3)
    cnv=G(cnv,.6)
    glow=G(cnv,10)*2.2+G(cnv,40)*3.5
    col=np.array([.80,.90,1.0])
    a+=cnv[...,None]*col*.95+glow[...,None]*np.array([.25,.45,.85])*.5
    d=np.hypot(X-cx,Y-cy)
    a+=(np.exp(-(d/30)**2)*.6)[...,None]*col
    # a few faint distant flakes, lower half only
    rng=np.random.default_rng(1812)
    for _ in range(40):
        x,y=rng.random()*W,(.32+rng.random()*.6)*H
        if np.hypot(x-cx,y-cy)<R*1.3: continue
        b=rng.random()**2*.25+.03
        s=np.s_[max(int(y)-6,0):int(y)+7,max(int(x)-6,0):int(x)+7]
        a[s]+=(np.exp(-((X[s]-x)**2+(Y[s]-y)**2)/4.0)*b)[...,None]*col
    save(a,'snowflake-on-black.jpg',1812,g=.004)

def text_center(dr,lines,font,y,fill,lh):
    for ln in lines:
        w=dr.textlength(ln,font=font); dr.text(((W-w)/2,y),ln,font=font,fill=fill); y+=lh
    return y

def end_softly():
    rng=np.random.default_rng(1815)
    d=np.hypot((X-W*.5)/W,(Y-H*.60)/H*0.7)
    a=np.array([.17,.08,.14])*(1.12-d[...,None]*1.0)+np.array([.03,.015,.03])
    a=a+G(rng.normal(0,1,(H,W)),.7)[...,None]*.012
    img=Image.fromarray((np.clip(a,0,1)*255).astype('uint8'))
    dr=ImageDraw.Draw(img)
    f=ImageFont.truetype(FONTI,96)
    y=text_center(dr,['let the year','end softly.'],f,int(H*.50),(242,222,214),134)
    dr.ellipse([W/2-7,y+70-7,W/2+7,y+70+7],fill=(214,170,140))
    img.save('images/end-softly.jpg',quality=93)

def glory():
    rng=np.random.default_rng(1819); t=Y/H
    a=sky([.004,.006,.02],[.02,.03,.08],[.07,.08,.16],split=.72)
    a=stars(a,rng,500,.16,.62,.45)
    # one bright star with long soft rays
    sx,sy=W*.5,H*.33
    dx,dy=X-sx,Y-sy; d=np.hypot(dx,dy)+1e-3
    core=np.exp(-(d/7)**2)*1.2+np.exp(-(d/40)**2)*.35+np.exp(-(d/220)**2)*.10
    rays=(np.exp(-(np.abs(dx)/2.2)**2)*np.exp(-np.abs(dy)/260)+np.exp(-(np.abs(dy)/2.2)**2)*np.exp(-np.abs(dx)/200))*.5
    diag=(np.exp(-(np.abs(dx-dy)/2.5)**2)+np.exp(-(np.abs(dx+dy)/2.5)**2))*np.exp(-d/90)*.25
    a+=(core+rays+diag)[...,None]*np.array([1.0,.93,.78])
    # rolling dark hills
    xs=np.arange(W,dtype='float32')
    for base,amp,col,seed in [(.80,35,[.05,.055,.10],41),(.85,25,[.025,.028,.055],43)]:
        e=H*base+np.sin(xs/W*2.4+seed)*H*.02+G1(np.random.default_rng(seed).normal(0,1,W).astype('float32'),60)*amp
        m=np.clip((Y-e[None,:])/1.5,0,1)
        a=a*(1-m[...,None])+m[...,None]*np.array(col)
    save(a,'_glory_base.jpg',1819)
    img=Image.open('images/_glory_base.jpg'); dr=ImageDraw.Draw(img)
    f=ImageFont.truetype(FONTI,74); f2=ImageFont.truetype(FONT,40)
    cream=(240,230,210)
    y=text_center(dr,['Glory to God in the highest,','and on earth peace,','good will toward men.'],f,int(H*.52),cream,104)
    text_center(dr,['LUKE 2:14'],f2,y+50,(196,170,120),50)
    img.save('images/glory-luke-2-14.jpg',quality=93)
    import os; os.remove('images/_glory_base.jpg')

if __name__=='__main__':
    icy_lake()
    grain(88,[(22,40,66),(92,124,160),(178,200,218),(236,240,244)],'grain-glacier.jpg',warp=1.15,f1=3.8,tilt=(1.2,3.0),f2=5.0,ph=1.7)
    snowflake()
    end_softly()
    grain(141,[(4,6,16),(18,32,84),(22,86,96),(176,150,104)],'grain-sapphire.jpg',warp=1.0,f1=3.6,tilt=(1.3,3.3),f2=5.4,ph=2.6,gamt=.06)
    glory()
