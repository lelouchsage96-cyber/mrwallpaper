import numpy as np, cv2
W,H=1440,3120
def noise(rng,h,w,s):
    n=rng.normal(0,1,(h//s+3,w//s+3)).astype(np.float32)
    return cv2.resize(n,(w+3*s,h+3*s),interpolation=cv2.INTER_CUBIC)[:h,:w]
def make(seed,cols,name,warp=1.0):
    rng=np.random.default_rng(seed); h,w=780,360
    y,x=np.mgrid[0:h,0:w].astype(np.float32)
    f=lambda s,k:cv2.GaussianBlur(noise(rng,h,w,s),(0,0),k)
    qx=f(260,40)*90*warp; qy=f(260,40)*140*warp
    mx=(x+qx).astype(np.float32); my=(y+qy).astype(np.float32)
    u=mx/w*1.6+my/h*3.4
    base=np.sin(u*4.6+np.sin(my/h*6.0+1.1)*1.7)+0.35*np.sin(u*1.3-mx/w*2+0.5)
    base=cv2.GaussianBlur(base.astype(np.float32),(0,0),6)
    v=(base-base.min())/(base.max()-base.min())
    v=cv2.resize(v,(W,H),interpolation=cv2.INTER_CUBIC)
    stops=np.linspace(0,1,len(cols)); C=np.array(cols,np.float32)/255
    img=np.dstack([np.interp(v,stops,C[:,i]) for i in range(3)]).astype(np.float32)
    g=np.random.default_rng(seed+1).normal(0,1,(H,W)).astype(np.float32)
    g=cv2.GaussianBlur(g,(0,0),.6)
    img=img+g[...,None]*.075*(0.6+0.4*v[...,None])
    cv2.imwrite(name,cv2.cvtColor((np.clip(img,0,1)*255).astype(np.uint8),cv2.COLOR_RGB2BGR),[cv2.IMWRITE_JPEG_QUALITY,94])
make(7,[(46,30,96),(120,86,196),(214,160,226),(250,214,226)],'grain-1.jpg')
make(12,[(14,36,44),(46,112,120),(150,206,186),(232,238,214)],'grain-2.jpg',1.1)
make(31,[(70,16,22),(176,52,52),(238,128,86),(252,214,170)],'grain-3.jpg',.9)
