"""Flat-cut D4 inlays. Reuse the host's bind space, driver and indexed draw."""
from math import ceil, sqrt, pi
import numpy as np
from PIL import Image
from pilot_texel_bake import _closest_point_on_triangle

WEIGHT = {'primary': 1., 'secondary': .5, 'guide': .25}
CHANNELS = {'albedo', 'normal', 'roughness', 'ao', 'emissive'}
CUT_ZONE = 25


def rear_weight(points,stance):
    x,y,z = points.T
    # Local load centre is the tenon at z=19. Keep its contact band rigid.
    back = -stance['forward']*(y-.55*(z-19))
    t = np.clip((back-2)/9,0,1)
    return t*t*(3-2*t)


def bind_stance(points,stance):
    x = points[:,0]
    taper = stance['taper']+stance['bias']*np.tanh(x/4)
    x *= 1-taper*rear_weight(points,stance)


def socket_wear(name,points,colors,shade,stance,anchor):
    # Recess under the foot of the crystal, not a painted light halo.
    cover = rear_weight(points,stance)*stance['shade'] if stance else np.zeros(len(points))
    if stance and stance.get('patina'):
        # Weather pale host ridges, keeping the dark recesses and hue intact.
        pale = np.clip((np.max(colors,axis=1)-.20)/.32,0,1)
        film = stance['patina']*pale*pale*(3-2*pale)
        colors *= 1-film[:,None]
        shade += .30*film
    if name==anchor['partId']:
        for c in anchor['crystals']:
            distance = np.linalg.norm(points-c['socket'],axis=1)/c['sizePx59']
            cover = np.maximum(cover,.86*np.clip((1.5-distance)*1.65,0,1))
    colors *= (1-cover[:,None])
    shade[:] = np.minimum(.74,shade+.69*cover)


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def facets(spec):
    direction = unit(np.array(spec['axis'], dtype=float))
    cross = np.cross(direction, [0., 0., 1.])
    if np.linalg.norm(cross) < .02:
        cross = np.cross(direction, [0., 1., 0.])
    u = unit(cross)
    v = np.cross(direction, u)
    center = np.array(spec['socket'])
    size = spec['sizePx59']
    form = spec['form']

    def rim(n, advance, radius, offset):
        angles = np.arange(n)*2*pi/n + offset
        arms = np.outer(np.cos(angles), u) + np.outer(np.sin(angles), v)
        return center + size * (advance*direction + radius*arms)

    count = spec['tris']
    if form == 'shard' and count in (12, 16):
        # Two staggered collars rather than the coplanar diagonals of a prism.
        n = count//4
        a = rim(n, .08, .425, .21)
        b = rim(n, .75, .39, .21+pi/n)
        rear, tip = center-.04*size*direction, center+.87*size*direction
        faces = []
        for i in range(n):
            j = (i+1)%n
            faces.extend([(rear,a[j],a[i]), (a[i],a[j],b[i]),
                          (b[i],a[j],b[j]), (b[i],b[j],tip)])
    else:
        n = count//2
        twist = {'cluster': .25, 'ring': .02, 'lattice': pi/4, 'shard': .5}[form]
        radius = .50 if form == 'cluster' else .45
        length = .58 if form == 'cluster' else .69
        waist = rim(n,.24,radius,twist)
        rear, tip = center-.23*size*direction, center+(.24+length)*size*direction
        faces = []
        for i in range(n):
            j = (i+1)%n
            faces.extend([(rear,waist[j],waist[i]), (waist[i],waist[j],tip)])
    return np.asarray(faces, dtype='<f4')


def tile_positions(base_faces, size, edge):
    # Organic charts keep their exact UVs. Use spare atlas margins, never another page.
    grid = ceil(sqrt(base_faces))
    used = grid * (size//grid)
    for y in range(0, size-edge+1, edge):
        for x in range(0, size-edge+1, edge):
            if x >= used or y >= used:
                yield x,y


def inlay_tiles(spec, bone, tiles, maps, edge, size, nominal):
    faces = facets(spec)
    tangent = unit(faces[:,1]-faces[:,0])
    normals = unit(np.cross(tangent,faces[:,2]-faces[:,0]))
    verts = np.zeros((len(faces),3,14),dtype='<f4')
    verts[:,:,:3] = faces
    verts[:,:,3:6] = normals[:,None]
    verts[:,:,6:9] = tangent[:,None]
    verts[:,:,9] = -1
    verts[:,:,12:] = [bone,CUT_ZONE]
    hue = np.array(spec['hue'])
    power = np.rint(hue * WEIGHT[spec['role']] * int(nominal*255))
    y,x = np.indices((edge,edge))
    d = np.minimum.reduce((x-1.5,y-1.5,(edge-x-y-1)/sqrt(2)))
    edge_glass = np.clip(.4-2.5*d,0,1)
    intensity, absorption = spec.get('glass', (.27,3.2))
    glass = 255*intensity*hue**absorption
    for f in range(len(faces)):
        # A pale fractured rind, a darker glass core and alternating cleavage planes.
        # Face normals come from the solid, not a baked light direction.
        x0,y0 = next(tiles,(None,None))
        if x0 is None:
            raise ValueError('no unoccupied crystal charts on this page')
        rect = np.s_[y0:y0+edge,x0:x0+edge]
        # In the linear roster atlas keep the glass dark between fractured edges.
        tone = (.96,1.,.98,1.02,1.)[f%5]
        rind = edge_glass[:,:,None]*(18+30*hue)
        maps['albedo'][rect] = np.rint(np.minimum(255,tone*glass+rind))
        maps['normal'][rect] = [128,128,255]
        maps['roughness'][rect] = 49+f%3*7 + edge_glass*5
        maps['ao'][rect] = 213+f%4*11
        maps['emissive'][rect] = power
        verts[f,:,10:12] = (np.array([[2,2],[edge-2,2],[2,edge-2]])+[x0,y0])/size
        verts[f,:,11] = 1-verts[f,:,11]
    return verts.reshape(-1,14)


def mount(entries, arrays, manifest, output):
    anchors = [e['crystalAnchor'] for e in entries if 'crystalAnchor' in e]
    if not anchors:
        return {}
    maps = {k:np.array(Image.open(output/(k+'.png'))) for k in CHANNELS}
    size = maps['ao'].shape[0]
    edge = 16
    tiles = tile_positions(sum(len(a)//3 for a in arrays.values()),size,edge)
    gate = manifest['emissive_gate']
    gate.update(target='crystalAnchor.partId',condition='D4 declared facets only')
    ranges = {}
    for a in anchors:
        key = a['partId']
        if set(a['channels']) != CHANNELS or len(a['channels']) != 5 or key in ranges:
            raise ValueError('invalid D4 response '+key)
        host = arrays[key].reshape(-1,3,14)
        start = len(host)
        ranges[key] = []
        chunks = [arrays[key]]
        for spec in a['crystals']:
            driver = manifest['bone_order'].index(spec['bone'])
            origin = np.asarray(spec['socket'],dtype=float)
            # A loose point in the air or a nearby surface on the other arm is not a socket.
            surface = host[host[:,0,12]==driver,:,:3]
            distance = min(np.linalg.norm(origin-_closest_point_on_triangle(origin,p,q-p,r-p))
                           for p,q,r in surface)
            if distance > .35:
                raise ValueError(f'{key}: detached socket {origin} d={distance:.4f}')
            cut = inlay_tiles(spec,driver,tiles,maps,edge,size,gate['normal_intensity'])
            ranges[key].append(dict(first_triangle=start,triangle_count=len(cut)//3,role=spec['role'],
                                    form=spec['form'],bone=driver,socket_distance=float(distance)))
            chunks.append(cut)
            start += len(cut)//3
        arrays[key] = np.concatenate(chunks)
    for k,pixels in maps.items():
        Image.fromarray(pixels).save(output/(k+'.png'))
    Image.fromarray(np.any(maps['emissive']!=0,axis=-1).astype('uint8')*255).save(output/'emissive_mask.png')
    return ranges
