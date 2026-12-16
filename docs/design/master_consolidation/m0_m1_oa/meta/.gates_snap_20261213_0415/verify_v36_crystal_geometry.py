"""Read the real indexed accessory triangles and their atlas islands without importing the builder."""
from collections import defaultdict
import numpy as np


def check(ok, message):
    if not ok:
        raise ValueError('D4: '+message)


def read_cuts(mesh, info, part, parent_count, entry, names, maps, allowed):
    anchor = entry.get('crystalAnchor')
    host = anchor and anchor['partId']==part['id']
    specs = anchor['crystals'] if host else []
    ranges = info.get('crystal_ranges',[])
    check(len(ranges)==len(specs), 'undeclared or missing cut')
    index = parent_count
    size = allowed.shape[0]
    rows = []
    for spec, record in zip(specs,ranges):
        n = record['triangle_count']
        check(8<=n<=16 and n==spec['tris'] and record['first_triangle']==index and
              record['role']==spec['role'] and record['form']==spec['form'], 'incorrect range')
        cut = mesh[index:index+n]
        index += n
        driver = names.index(spec['bone'])
        check(len(cut)==n and np.isfinite(cut).all() and record['bone']==driver and
              spec['bone'] in part['bones'] and np.all(cut[:,:,12]==driver) and np.all(cut[:,:,13]==25),
              'wrong driver, zone or count')
        xyz = cut[:,:,:3].astype(float)
        normals = cut[:,:,3:6].astype(float)
        vec = np.cross(xyz[:,1]-xyz[:,0],xyz[:,2]-xyz[:,0])
        check(np.min(np.linalg.norm(vec,axis=1))>1e-6, 'degenerate facet')
        actual = vec/np.linalg.norm(vec,axis=1,keepdims=True)
        same = np.min(np.sum(normals*np.roll(normals,1,axis=1),axis=2))
        check(same>=.99 and np.allclose(normals,actual[:,None],atol=.0001), 'non-flat facet')
        neighbors = defaultdict(list)
        for i,tri in enumerate(xyz):
            for p,q in zip(tri,np.roll(tri,-1,axis=0)):
                neighbors[tuple(sorted((tuple(p),tuple(q))))].append((i,tuple(p)))
        check(all(len(pair)==2 and pair[0][1]!=pair[1][1] for pair in neighbors.values()), 'open edge')
        cos = [actual[a[0]]@actual[b[0]] for a,b in neighbors.values()]
        angle = np.degrees(np.arccos(np.clip(max(cos),-1,1)))
        volume = np.sum(vec*xyz[:,0])/6
        check(angle>=35 and volume>.01, 'soft edge or missing thickness')
        # Socket must be inside this convex shell, and the same driver of the host
        # must physically penetrate it. Clip real host triangles by every facet.
        origin = np.asarray(spec['socket'])
        check(np.all(np.sum((origin-xyz[:,0])*actual,axis=1)<0), 'socket outside crystal')
        host_faces = mesh[:parent_count]
        candidates = host_faces[host_faces[:,0,12]==driver,:,:3].astype(float)
        check(intersects(candidates,xyz[:,0],actual), 'crystal does not meet the host')
        hue = np.array(spec['hue'])
        weight = {'primary':1,'secondary':.5,'guide':.25}[spec['role']]
        expected = np.rint(hue*weight*25).astype(int)
        uv = cut[:,:,10:12]*[size,-size]+[0,size]
        for chart in uv:
            x,y = np.rint(chart[0]).astype(int)
            check(np.allclose(chart,[[x,y],[x+12,y],[x,y+12]]) and 2<=x<=size-14 and 2<=y<=size-14,
                  'invalid crystal island')
            tile = np.s_[y-2:y+14,x-2:x+14]
            check(not allowed[tile].any(),'overlapping cuts')
            allowed[tile] = True
            check(np.all(maps['emissive'][tile]==expected) and not maps['metallic'][tile].any() and
                  np.all(maps['normal'][tile]==[128,128,255]) and maps['albedo'][tile].max()>0 and
                  maps['ao'][tile].min()>=200 and maps['roughness'][tile].min()>=46 and
                  maps['roughness'][tile].max()<=82,'incorrect crystal material')
        rows.append(dict(role=spec['role'],first=index-n,tris=n,driver=driver,
                         normalDot=float(same),minAngle=float(angle),volume=float(volume),encodedRGB=expected.tolist()))
    check(len(mesh)==index and len(mesh)==info['triangle_count'] and info['high_triangles']>index,
          'unaccounted triangles')
    return rows


def intersects(triangles, origins, normals):
    for tri in triangles:
        poly = list(tri)
        for p,n in zip(origins,normals):
            clipped = []
            for i,b in enumerate(poly):
                a = poly[i-1]
                da,db = (a-p)@n,(b-p)@n
                if (da<0)!=(db<0):
                    clipped.append(a+(b-a)*(da/(da-db)))
                if db<0:
                    clipped.append(b)
            if not clipped:
                break
            poly = clipped
        else:
            return True
    return False
