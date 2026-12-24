import math
def ll2px(lat,lon,z):
    n=256*2**z; x=(lon+180)/360*n
    s=math.sin(math.radians(lat)); y=(0.5-math.log((1+s)/(1-s))/(4*math.pi))*n
    return x,y
def px2ll(x,y,z):
    n=256*2**z
    return math.degrees(math.atan(math.sinh(math.pi*(1-2*y/n)))), x/n*360-180
