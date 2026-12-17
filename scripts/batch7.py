# Batch 7 (17-18 Dec): pine-ridge-stars (night landscape, from blue-hour-snow + lone-subject-under-night-sky trend),
# winter-is-a-pause (own short quote, deep pine + cream, seasonal winter palette trend),
# grain-winterberry (grainy silk gradient, seasonal pine/cranberry/cream palette)
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter as G, gaussian_filter1d as G1
W,H=1440,3120
Y,X=np.mgrid[0:H,0:W].astype('float32')
def save(a,name,seed=0,g=.006):
    rng=np.random.default_rng(seed); a=np.clip(a,0,1)
    z=rng.normal(0,g,a.shape[:2]+(1,))*np.clip(a.max(2,keepdims=True)*10,0,1)
    Image.fromarray((np.clip(a+z,0,1)*255+.5).astype('uint8')).save('images/'+name,quality=93)

def pine_ridge():
    rng=np.random.default_rng(2207); t=Y/H
    top=np.array([.008,.012,.035]); mid=np.array([.03,.05,.12]); low=np.array([.10,.14,.26])
    k=np.clip(t/.66,0,1)[...,None]
    a=top*(1-k)**2+mid*2*k*(1-k)+low*k**2
    # faint milky band, diagonal, lower sky only
    u=(X*0.55+Y*0.83)/H; band=np.exp(-((u-.60)/.05)**2)
    n=G(rng.normal(0,1,(H//8,W//8)),3); n=cv2.resize(n.astype('float32'),(W,H))
    n=(n-n.min())/(n.max()-n.min())
    fade=np.clip((t-.24)/.12,0,1)*np.clip((.68-t)/.08,0,1)
    a+=(band*(.35+.65*n)*fade*.09)[...,None]*np.array([.75,.82,1])
    for _ in range(900):
        x,y=rng.random()*W,(.18+rng.random()*.5)*H
        b=rng.random()**3*.75+.05
        if rng.random()<.5: b*=(0.4+band[int(y),int(x)]*1.5)
        s=np.s_[max(int(y)-4,0):int(y)+5,max(int(x)-4,0):int(x)+5]
        a[s]+=(np.exp(-((X[s]-x)**2+(Y[s]-y)**2)/1.0)*b)[...,None]*np.array([.9,.95,1])
    def ridge(base,amp,s1,s2,seed):
        r=np.random.default_rng(seed)
        return base+G1(r.normal(0,1,W).astype('float32'),s1)*amp+G1(r.normal(0,1,W).astype('float32'),s2)*amp*3
    xs=np.arange(W,dtype='float32')
    for base,amp,col,seed in [(.67,60,np.array([.12,.15,.26]),11),(.72,80,np.array([.20,.24,.36]),13)]:
        e=ridge(H*base,amp,30,160,seed)
        m=np.clip((Y-e[None,:])/1.5,0,1); sh=np.clip((Y-e[None,:])/(H*.2),0,1)[...,None]
        a=a*(1-m[...,None])+m[...,None]*(col*(1-sh*.45))
    # near snowy ridge rising to the left
    e=H*.80-(1-xs/W)*H*.07+G1(np.random.default_rng(17).normal(0,1,W).astype('float32'),50)*14
    m=np.clip((Y-e[None,:])/1.5,0,1); depth=np.clip((Y-e[None,:])/(H*.2),0,1)
    snow=np.array([.30,.36,.52])*(1-depth[...,None]*.6)
    a=a*(1-m[...,None])+m[...,None]*snow
    # lone pine on the ridge
    px=W*.30; base=e[int(px)]+6; th=520
    sil=np.zeros((H,W),'float32')
    r=np.random.default_rng(5)
    tiers=14
    for i in range(tiers):
        f=i/(tiers-1); yt=base-th+f*th*.86; hw=18+f*130
        tri=(Y>yt)&(Y<yt+th*.16)&(np.abs(X-px-r.normal(0,3))<hw*(Y-yt)/(th*.16))
        sil=np.maximum(sil,tri.astype('float32'))
    trunk=(np.abs(X-px)<9)&(Y>base-60)&(Y<base+4)
    sil=np.maximum(sil,trunk.astype('float32'))
    sil=G(sil,.8)
    a=a*(1-sil[...,None])+sil[...,None]*np.array([.015,.02,.035])
    a=a*(1-.5*np.clip((t-.88)/.12,0,1))[...,None]
    save(a,'pine-ridge-stars.jpg',2207)

def quote():
    rng=np.random.default_rng(1218); t=Y/H
    d=np.hypot((X-W*.5)/W,(Y-H*.56)/H*0.6)
    a=np.array([.055,.12,.10])*(1.15-d[...,None]*0.9)
    a=a+G(rng.normal(0,1,(H,W)),.7)[...,None]*.012
    img=Image.fromarray((np.clip(a,0,1)*255).astype('uint8'))
    dr=ImageDraw.Draw(img)
    f=ImageFont.truetype('/usr/share/fonts/truetype/google-fonts/Lora-Italic-Variable.ttf',92)
    cream=(238,228,206)
    lines=['winter is a pause,','not an ending.']
    y=int(H*.50)
    for ln in lines:
        w=dr.textlength(ln,font=f); dr.text(((W-w)/2,y),ln,font=f,fill=cream); y+=128
    dr.line([(W/2-60,y+70),(W/2+60,y+70)],fill=(176,150,104),width=3)
    img.save('images/winter-is-a-pause.jpg',quality=93)

def grain(seed,cols,name,warp=1.0,f1=4.6,tilt=(1.6,3.4),f2=6.0):
    rng=np.random.default_rng(seed); h,w=780,360
    y,x=np.mgrid[0:h,0:w].astype(np.float32)
    def noise(s):
        n=rng.normal(0,1,(h//s+3,w//s+3)).astype(np.float32)
        return cv2.resize(n,(w+3*s,h+3*s),interpolation=cv2.INTER_CUBIC)[:h,:w]
    ff=lambda s,k:cv2.GaussianBlur(noise(s),(0,0),k)
    qx=ff(260,40)*90*warp; qy=ff(260,40)*140*warp
    mx=x+qx; my=y+qy
    u=mx/w*tilt[0]+my/h*tilt[1]
    b=np.sin(u*f1+np.sin(my/h*f2+0.4)*1.9)+0.35*np.sin(u*1.1-mx/w*2.4+1.3)
    b=cv2.GaussianBlur(b.astype(np.float32),(0,0),6)
    v=(b-b.min())/(b.max()-b.min())
    v=cv2.resize(v,(W,H),interpolation=cv2.INTER_CUBIC)
    st=np.linspace(0,1,len(cols)); C=np.array(cols,np.float32)/255
    img=np.dstack([np.interp(v,st,C[:,i]) for i in range(3)]).astype(np.float32)
    g=cv2.GaussianBlur(np.random.default_rng(seed+1).normal(0,1,(H,W)).astype(np.float32),(0,0),.6)
    img=img+g[...,None]*.075*(0.6+0.4*v[...,None])
    Image.fromarray((np.clip(img,0,1)*255+.5).astype(np.uint8)).save('images/'+name,quality=93)

if __name__=='__main__':
    pine_ridge(); quote()
    grain(72,[(20,46,40),(118,32,50),(220,132,136),(246,228,214)],'grain-winterberry.jpg',warp=.8,f1=4.0,tilt=(1.5,3.0),f2=5.6)
