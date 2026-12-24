import sys, os, json, time, urllib.request, io
sys.path.insert(0,'scripts')
import numpy as np
from PIL import Image
from shapely.geometry import box, mapping
from shapely.ops import unary_union
from geo import ll2px, px2ll
src=np.array(Image.open('data/boundary_source.png').convert('RGB')).astype(float)
H,W,_=src.shape
red=(src[...,0]>170)&(src[...,1]<90)&(src[...,2]<90)
UA={'User-Agent':'village-3d-map/1.0 (personal hobby project)'}
def mosaic(z):
    cx,cy=ll2px(46.097,29.722,z); x0,x1=int((cx-700)//256),int((cx+700)//256); y0,y1=int((cy-650)//256),int((cy+650)//256)
    M=Image.new('RGB',((x1-x0+1)*256,(y1-y0+1)*256))
    for tx in range(x0,x1+1):
        for ty in range(y0,y1+1):
            p=f'data/imagery/osm_{z}_{tx}_{ty}.png'
            if not os.path.exists(p):
                d=urllib.request.urlopen(urllib.request.Request(f'https://tile.openstreetmap.org/{z}/{tx}/{ty}.png',headers=UA),timeout=60).read()
                open(p,'wb').write(d); time.sleep(0.5)
            M.paste(Image.open(p).convert('RGB'),((tx-x0)*256,(ty-y0)*256))
    return M,x0*256,y0*256
def edges(a):
    g=a.mean(axis=2); e=np.zeros_like(g)
    e[1:,1:]=np.abs(np.diff(g,axis=0))[:,1:]+np.abs(np.diff(g,axis=1))[1:,:]
    return np.minimum(e,40)
# mask out the red line (dilated) before matching
m=red.copy()
for _ in range(3):
    m=m|np.roll(m,1,0)|np.roll(m,-1,0)|np.roll(m,1,1)|np.roll(m,-1,1)
t=edges(src); t[m]=0; t-=t[~m].mean(); t[m]=0
best=None
for z,scales in ((13,[round(0.4+0.005*i,3) for i in range(61)]),(12,[round(0.8+0.01*i,2) for i in range(51)])):
    M,ox,oy=mosaic(z)
    for s in scales:
        A=edges(np.array(M.resize((round(M.width*s),round(M.height*s)),Image.LANCZOS)).astype(float))
        if A.shape[0]<H or A.shape[1]<W: continue
        sh=(A.shape[0]+H,A.shape[1]+W)
        C=np.fft.irfft2(np.fft.rfft2(A,sh)*np.conj(np.fft.rfft2(t,sh)),sh)[:A.shape[0]-H+1,:A.shape[1]-W+1]
        I=np.zeros((A.shape[0]+1,A.shape[1]+1)); I2=I.copy()
        I[1:,1:]=A.cumsum(0).cumsum(1); I2[1:,1:]=(A*A).cumsum(0).cumsum(1)
        win=lambda S: S[H:,W:]-S[:-H,W:]-S[H:,:-W]+S[:-H,:-W]
        var=np.maximum(win(I2)-win(I)**2/(H*W),1)
        score=C/np.sqrt(var*(t*t).sum())
        iy,ix=np.unravel_index(score.argmax(),score.shape)
        pass
        if best is None or score[iy,ix]>best[0]: best=(score[iy,ix],z,s,ox+ix/s,oy+iy/s)
sc,z,s,X,Y=best
# interior of the drawn line
wall=red.copy()
wall=wall|np.roll(wall,1,0)|np.roll(wall,1,1)
out=np.zeros((H,W),bool); out[0,:]=out[-1,:]=True; out[:,0]=out[:,-1]=True; out&=~wall
while True:
    n=out|np.roll(out,1,0)|np.roll(out,-1,0)|np.roll(out,1,1)|np.roll(out,-1,1); n&=~wall
    if n.sum()==out.sum(): break
    out=n
inside=~out
rects=[]
for y in range(H):
    xs=np.flatnonzero(inside[y])
    if not len(xs): continue
    for run in np.split(xs,np.flatnonzero(np.diff(xs)>1)+1): rects.append(box(run[0],y,run[-1]+1,y+1))
g=unary_union(rects)
if g.geom_type!='Polygon': g=max(g.geoms,key=lambda p:p.area)
g=g.buffer(-1.5).simplify(1.2)
ring=[]
for x,y in g.exterior.coords:
    la,lo=px2ll(X+x/s,Y+y/s,z); ring.append([round(lo,6),round(la,6)])
json.dump({'match':{'zoom':z,'scale':s,'score':float(sc)},'ring':ring},open('data/boundary.json','w'))
lats=[p[1] for p in ring]; lons=[p[0] for p in ring]
print('best z',z,'scale',s,'points',len(ring),'lat',min(lats),max(lats),'lon',min(lons),max(lons),'topleft',px2ll(X,Y,z))
