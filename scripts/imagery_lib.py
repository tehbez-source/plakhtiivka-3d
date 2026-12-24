import os, time, urllib.request
def get(z,x,y):
    p=f'data/imagery/esri_{z}_{x}_{y}.jpg'
    if not os.path.exists(p):
        u=f'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        for i in range(3):
            try:
                d=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'village-3d-map/1.0 (personal hobby project)'}),timeout=60).read()
                open(p,'wb').write(d); break
            except Exception: time.sleep(2)
    return p if os.path.exists(p) else None
