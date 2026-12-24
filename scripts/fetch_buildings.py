import sys, csv, math, gzip, json, urllib.request, os
def quadkey(lat, lon, z):
    n=2**z; x=int((lon+180)/360*n)
    s=math.sin(math.radians(lat)); y=int((0.5-math.log((1+s)/(1-s))/(4*math.pi))*n)
    q=''
    for i in range(z,0,-1):
        m=1<<(i-1); q+=str((1 if x&m else 0)+(2 if y&m else 0))
    return q
d=sys.argv[1]
keys={quadkey(a,o,9) for a in (46.062,46.16) for o in (29.68,29.766)}
rows=[r for r in csv.DictReader(open(os.path.join(d,'links.csv'),encoding='utf-8')) if r['QuadKey'].zfill(9) in keys and r['Location']=='Ukraine']
feats=[]
for i,r in enumerate(rows):
    p=os.path.join(d,f'part{i}.csv.gz')
    urllib.request.urlretrieve(r['Url'],p)
    for line in gzip.open(p,'rt',encoding='utf-8'):
        f=json.loads(line)
        pts=f['geometry']['coordinates'][0]
        lon=sum(a[0] for a in pts)/len(pts); lat=sum(a[1] for a in pts)/len(pts)
        if 46.062<=lat<=46.160 and 29.680<=lon<=29.766: feats.append(f)
json.dump(feats,open(os.path.join(d,'village.json'),'w'))
h=[f['properties'].get('height',-1) for f in feats]
print('quadkeys',keys,'files',len(rows),'buildings',len(feats),'with height',sum(1 for x in h if x and x>0))
