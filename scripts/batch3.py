# Moon path: thin crescent low over a black sea, broken reflection column. AMOLED.
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as G, gaussian_filter1d as G1
W,H=1440,3120; rng=np.random.default_rng(31)
Y,X=np.mgrid[0:H,0:W].astype('float32')
hz=H*.60                       # horizon
mx,my,R=W*.5,H*.47,118         # moon
a=np.zeros((H,W,3),'float32')
# faint sky glow around moon, fading to true black
d=np.hypot(X-mx,Y-my)
# crescent: disc minus offset disc, soft edge
disc=np.clip((R-d)/1.6+.5,0,1)
d2=np.hypot(X-(mx+46),Y-(my-30)); cut=np.clip((R-d2)/4+.5,0,1)  # soft terminator
cres=np.clip(disc-cut,0,1)
earth=G(disc*(1-cres),3)*.012                      # faint earthshine on dark side
glow=G(cres,30)*.9+G(cres,110)*1.6+np.exp(-d/900)*.03   # halo from the lit edge only
a+=glow[...,None]*np.array([.62,.70,.95])*.35
a+=(cres*1.0)[...,None]*np.array([1,.97,.90])+earth[...,None]*np.array([.6,.7,.9])
# a few stars, upper-middle only, avoid clock zone
for _ in range(55):
    x,y=rng.random()*W,(0.30+rng.random()*.26)*H; b=rng.random()**3*.55+.05
    s=np.s_[int(y)-4:int(y)+5,int(x)-4:int(x)+5]
    if np.hypot(x-mx,y-my)<R*2.2: continue
    a[s]+=(np.exp(-((X[s]-x)**2+(Y[s]-y)**2)/1.3)*b)[...,None]
# sea: everything below horizon black, plus reflection column made of broken horizontal glints
sea=(Y>hz)
t=np.clip((Y-hz)/(H-hz),0,1)
width=40+t*330                                   # column widens toward viewer
ripple=G(rng.normal(0,1,(H,W)),(1.6,22))         # stretched horizontally
ripple=ripple/ripple.std()
lines=np.clip(ripple-0.55,0,None)
col=np.exp(-((X-mx)/width)**2*1.4)*np.exp(-t*2.4)
refl=lines*col*1.25*sea
refl=G(refl,(.6,1.2))
a+=refl[...,None]*np.array([1,.96,.88])
# faint sheen near horizon line
a+=(np.exp(-((Y-hz)/3)**2)*np.exp(-((X-mx)/260)**2)*.18)[...,None]*np.array([.8,.85,1])
a=np.clip(a,0,1)
z=rng.normal(0,.006,(H,W,1))*np.clip(a.max(2,keepdims=True)*12,0,1)
Image.fromarray((np.clip(a+z,0,1)**1.0*255).astype('uint8')).save('images/moon-path.jpg',quality=93)
