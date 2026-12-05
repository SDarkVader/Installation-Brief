from pathlib import Path
import argparse
import copy
import hashlib
import json
import math
import re
import struct
import subprocess

import numpy as np

HERE = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description='Build the illustrative ANT-021 Bay F shallow-water review GLB.')
parser.add_argument('--focus', type=Path, default=HERE.parent/'act1-focus.glb')
parser.add_argument('--native', type=Path, default=Path('/tmp/ant021-editable-act1/ant021-source.glb'))
parser.add_argument('--out', type=Path, default=HERE/'shallow-bay.glb')
args = parser.parse_args()

def read_glb(path):
    data = path.read_bytes()
    magic, version, size, json_size, json_type = struct.unpack_from('<5I',data)
    assert (magic,version,size,json_type)==(0x46546c67,2,len(data),0x4e4f534a)
    length, kind = struct.unpack_from('<II',data,20+json_size)
    assert (length,kind)==(size-28-json_size,0x004e4942)
    return json.loads(data[20:20+json_size]),data[28+json_size:],hashlib.sha256(data).hexdigest()

doc, data, focus_sha = read_glb(args.focus)
source, native_data, native_sha = read_glb(args.native)
binary=bytearray(data)
scene=doc['scenes'][doc.get('scene',0)]
root_names={node.get('name'):i for i,node in enumerate(doc['nodes'])}

def append(item, value):
    doc.setdefault(item,[]).append(value)
    return len(doc[item])-1

def put_view(payload, target=None):
    binary.extend(b'\0'*(-len(binary)%4))
    entry={'buffer':0,'byteOffset':len(binary),'byteLength':len(payload)}
    if target: entry['target']=target
    binary.extend(payload)
    return append('bufferViews',entry)

def values(numbers, kind, dtype='<f4', target=None, bounded=True):
    array=np.asarray(numbers,dtype=dtype)
    entry={'bufferView':put_view(array.tobytes(),target),'count':len(array),
           'componentType':5126 if dtype=='<f4' else 5123,'type':kind}
    if bounded:
        multi=array.reshape(len(array),-1)
        entry.update(min=multi.min(axis=0).tolist(),max=multi.max(axis=0).tolist())
    return append('accessors',entry)

def raw_bounds(document, node, primitive=None):
    pos=document['meshes'][node['mesh']]['primitives'][primitive or 0]['attributes']['POSITION']
    a=document['accessors'][pos]
    offset=np.asarray(node.get('translation',[0,0,0]))
    assert 'rotation' not in node and 'matrix' not in node and node.get('scale',[1,1,1])==[1,1,1]
    return [np.asarray(a['min'])+offset,np.asarray(a['max'])+offset]

def raw_bytes(document, blob, accessor):
    a=document['accessors'][accessor]
    view=document['bufferViews'][a['bufferView']]
    start=view.get('byteOffset',0)
    return blob[start:start+view['byteLength']]

native_index=next(i for i,n in enumerate(source['nodes']) if n.get('name')=='Relief vessel aperture')
boat=copy.deepcopy(source['nodes'][native_index])
assert len(boat['children'])==8
ship_parts={}
for child in boat['children']:
    node=copy.deepcopy(source['nodes'][child])
    mesh=copy.deepcopy(source['meshes'][node['mesh']])
    for p in mesh['primitives']:
        material=copy.deepcopy(source['materials'][p['material']])
        assert 'Texture' not in json.dumps(material),material['name']
        p['material']=append('materials',material)
        accessors={**p['attributes'],'indices':p['indices']}
        for key, index in accessors.items():
            a=copy.deepcopy(source['accessors'][index])
            v=source['bufferViews'][a['bufferView']]
            assert 'byteStride' not in v and not v.get('extensions')
            a['bufferView']=put_view(raw_bytes(source,native_data,index),v.get('target'))
            if key=='indices': p[key]=append('accessors',a)
            else: p['attributes'][key]=append('accessors',a)
    node['mesh']=append('meshes',mesh)
    ship_parts[node['name']]=append('nodes',node)

boat['name']='Shallow Bay Vessel'
boat['children']=list(ship_parts.values())
boat['extras']={'source':'ANT-021 native relief tender, eight native meshes'}
boat_index=append('nodes',boat)
scene['nodes'].append(boat_index)
legacy_root=root_names['Relief vessel aperture']
scene['nodes'].remove(legacy_root)

cells={name:i for name,i in root_names.items() if name and re.fullmatch(r'[A-H]-[0-9]{2}-[0-9]{2}',name)}
assert len(cells)==800
target=doc['nodes'][cells['F-09-02']]
cell_bounds=raw_bounds(doc,target)
landing_cells=['F-09-00','F-09-01','F-09-02']
floes=[]
for name,i in root_names.items():
    if not name or not re.fullmatch(r'Act1_Brash_Ice_[0-9]{2}',name): continue
    node=doc['nodes'][i]
    pos_accessor=doc['meshes'][node['mesh']]['primitives'][0]['attributes']['POSITION']
    a=doc['accessors'][pos_accessor]
    pos=np.asarray(node['translation'])
    radius=float(np.linalg.norm(np.maximum(np.abs(a['min']),np.abs(a['max']))*node.get('scale',[1,1,1])))
    floes.append({'name':name,'position':pos.tolist(),'radius':radius})
assert len(floes)==12
layout={'cell':[v.tolist() for v in cell_bounds],'floes':floes,
        'cells':{id:[b.tolist() for b in raw_bounds(doc,doc['nodes'][cells[id]])] for id in landing_cells}}

node_script = """
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const layout=JSON.parse(readFileSync(0,'utf8'));
const {shallowBay: plan, shallowBayStates: states, sampleShallowBay: sample}=await import(pathToFileURL(process.argv[1]));
const samples=Object.fromEntries(Object.keys(states).map(state=>[state,Array.from({length:plan.fps*plan.seconds+1},(_,i)=>sample(i/(plan.fps*plan.seconds),state,layout))]));
process.stdout.write(JSON.stringify({plan,states,samples}));
"""
motion=json.loads(subprocess.check_output(['node','--input-type=module','-e',node_script,str(HERE/'shallow-bay-model.mjs')],
    input=json.dumps(layout).encode()))
plan=motion['plan']
assert len(motion['states'])==2
boat['translation']=plan['start']
boat['rotation']=[0,math.sqrt(.5),0,math.sqrt(.5)]
boat['scale']=[plan['vesselScale']]*3
initial=next(iter(motion['samples'].values()))[0]
source_mat=doc['materials'][doc['meshes'][target['mesh']]['primitives'][0]['material']]
accent=copy.deepcopy(source_mat)
accent['name']='Bay F · selected shallow ice cell'
accent['pbrMetallicRoughness']['baseColorFactor']=[.23,.64,.74,1]
accent['emissiveFactor']=[.025,.074,.088]
accent_index=append('materials',accent)
for id in landing_cells:
    node=doc['nodes'][cells[id]]
    node['translation'][1]=initial['cells'][id]
    node['extras'].update({'illustrativeLandingIce':True,'initialOffsetM':initial['cells'][id]})
    for p in doc['meshes'][node['mesh']]['primitives']:
        p['material']=accent_index

def primitive(name, verts, triangles, material, colors=None, normals=None):
    attrs={'POSITION':values(verts,'VEC3',target=34962)}
    if colors is not None: attrs['COLOR_0']=values(colors,'VEC4',target=34962,bounded=False)
    if normals is not None: attrs['NORMAL']=values(normals,'VEC3',target=34962,bounded=False)
    return append('meshes',{'name':name,'primitives':[{'attributes':attrs,
        'indices':values(triangles,'SCALAR',dtype='<u2',target=34963),'material':material}]})

bed_material=append('materials',{'name':'Illustrative shallow lane · depth datum','doubleSided':True,
    'pbrMetallicRoughness':{'baseColorFactor':[.14,.20,.21,1],'metallicFactor':0,'roughnessFactor':.83}})
bed_extents=[[plan['gate'][0],plan['bed'],-6.916],[plan['gate'][1],plan['bed'],-6.404]]
(x0,y,z0),(x1,_,z1)=bed_extents
bed_mesh=primitive('Rehearsal depth datum',[[x0,y,z0],[x0,y,z1],[x1,y,z1],[x1,y,z0]],[0,1,2,0,2,3],bed_material)
bed_index=append('nodes',{'name':'Shallow Bay Bed · illustrative depth datum','mesh':bed_mesh,
    'extras':{'depthM':plan['water']-y,'scope':'Modeled lane depth for simulation only'}})
scene['nodes'].append(bed_index)

def array_from(accessor, columns):
    a=doc['accessors'][accessor]
    v=doc['bufferViews'][a['bufferView']]
    kind={5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']]
    return np.frombuffer(data,dtype=kind,offset=v.get('byteOffset',0)+a.get('byteOffset',0),
        count=a['count']*columns).reshape(-1,columns)

def trim_polygon(poly, limit, side):
    clipped=[]
    for a,b in zip(poly,poly[1:]+poly[:1]):
        keep_a=side*(a[0]-limit)>=0
        keep_b=side*(b[0]-limit)>=0
        if keep_a: clipped.append(a)
        if keep_a!=keep_b: clipped.append(a+(b-a)*((limit-a[0])/(b[0]-a[0])))
    return clipped

basin=doc['nodes'][root_names['Act1_Water_Basin']]
source_basin=doc['meshes'][basin['mesh']]['primitives'][0]
points=array_from(source_basin['attributes']['POSITION'],3)
normals=array_from(source_basin['attributes']['NORMAL'],3)
indices=array_from(source_basin['indices'],1).ravel().reshape(-1,3)
opening_left,opening_right=plan['gate']
retained=[]; modified=[]
for triangle in indices:
    pos=points[triangle]
    if pos[:,2].min()>-6.70 and pos[:,1].max()>.86 and pos[:,0].min()<opening_right and pos[:,0].max()>opening_left:
        modified.append(triangle)
    else:
        retained.append(triangle)
assert len(modified)==6,len(modified)
gate_vertices=[]; gate_normals=[]
def gate_triangle(vertices, shades):
    gate_vertices.extend(vertices)
    gate_normals.extend(shades)
for triangle in retained:
    gate_triangle(points[triangle],normals[triangle])
for triangle in modified:
    both=np.column_stack([points[triangle],normals[triangle]])
    for cap,sign in [(opening_left,-1),(opening_right,1)]:
        kept=trim_polygon(list(both),cap,sign)
        for i in range(1,len(kept)-1):
            section=np.array([kept[0],kept[i],kept[i+1]])
            gate_triangle(section[:,:3],section[:,3:])
front_z=plan['entryBoundary'][2]
for gx,normal in [(opening_left,[1,0,0]),(opening_right,[-1,0,0])]:
    a,b,c,d=([gx,.762,front_z],[gx,.87,front_z],[gx,.87,-6.682],[gx,.762,-6.682])
    gate_triangle([a,b,c] if gx==opening_left else [a,c,b],[normal]*3)
    gate_triangle([a,c,d] if gx==opening_left else [a,d,c],[normal]*3)
basin['mesh']=primitive('Fitted basin with illustrative entry aperture',gate_vertices,list(range(len(gate_vertices))),
    source_basin['material'],normals=gate_normals)
basin['extras']={'reviewOnlyEntrance':True,'openingXM':plan['gate'],'entryPlaneZM':front_z}

ocean=doc['nodes'][root_names['Act1_Level_Water_Surface']]
ocean_mat=doc['meshes'][ocean['mesh']]['primitives'][0]['material']
approach_points=[(opening_left,plan['water'],front_z+.00015),(opening_left,plan['water'],-6.404),
    (opening_right,plan['water'],-6.404),(opening_right,plan['water'],front_z+.00015)]
approach_mesh=primitive('Illustrative threshold water apron',approach_points,[0,1,2,0,2,3],ocean_mat,normals=[[0,1,0]]*4)
scene['nodes'].append(append('nodes',{'name':'Shallow Bay Water Apron · review extension','mesh':approach_mesh}))

def box(name, lo, hi, material):
    points=[[x,y,z] for x in [lo[0],hi[0]] for y in [lo[1],hi[1]] for z in [lo[2],hi[2]]]
    return primitive(name,points,[0,4,6,0,6,2,1,3,7,1,7,5,0,1,5,0,5,4,2,6,7,2,7,3,
        0,2,3,0,3,1,4,5,7,4,7,6],material)
for suffix,x in [('West',opening_left),('East',opening_right)]:
    edge=box('Illustrative apron edge',[x-.004,.795,-6.694],[x+.004,.866,-6.404],source_basin['material'])
    scene['nodes'].append(append('nodes',{'name':f'Shallow Approach · {suffix} lip','mesh':edge}))

landing=plan['landing']
landing_lo=[landing['left'],.847,landing['backZ']]
landing_hi=[landing['right'],landing['top'],landing['frontZ']]
landing_material=append('materials',{'name':'Pale carved ice at the landing','doubleSided':True,
    'pbrMetallicRoughness':{'baseColorFactor':[.39,.70,.78,1],'metallicFactor':.09,'roughnessFactor':.51},
    'emissiveFactor':[.031,.079,.091]})
shelf=primitive('Low scalloped ice step',[
    [landing_lo[0],.854,-6.920],[landing_lo[0]+.016,.855,-6.916],[landing_hi[0]-.023,.854,landing['frontZ']],
    [landing_hi[0],.854,-6.922],[landing_lo[0],.869,landing['backZ']],[landing_hi[0],.871,landing['backZ']],
    [landing_lo[0]+.020,.871,-6.922],[landing_hi[0]-.017,.870,-6.921],
    [landing_lo[0]+.012,.849,-6.946],[landing_hi[0]-.009,.849,-6.947]],
    [0,1,6,0,6,4,1,2,7,1,7,6,2,3,7,3,5,7,4,6,7,4,7,5,0,4,8,3,9,5,4,5,9,4,9,8,0,8,9,0,9,3],landing_material)
shelf_index=append('nodes',{'name':'Shallow Bay Landing · low ice step','mesh':shelf})
scene['nodes'].append(shelf_index)
board_material=append('materials',{'name':'Sealed oak · illustrative landing board','doubleSided':True,
    'pbrMetallicRoughness':{'baseColorFactor':[.35,.19,.082,1],'metallicFactor':0,'roughnessFactor':.55}})
board_verts=[]
for xx in [-.016,.016]:
    for yy in [0,.003]:
        for zz in [-.041,0]:
            board_verts.append([xx,yy+(.010 if zz==0 else 0),zz])
board=primitive('Short landing board',board_verts,[0,4,6,0,6,2,1,3,7,1,7,5,0,1,5,0,5,4,2,6,7,2,7,3,
    0,2,3,0,3,1,4,5,7,4,7,6],board_material)
board_index=append('nodes',{'name':plan['gangway'],'mesh':board,
    'extras':{'visualRole':'Illustrative short board reaching over the measured bow gap'}})
scene['nodes'].append(board_index)

foam_material=append('materials',{'name':'Diffuse ice-blue wake and shore ripple','doubleSided':True,
    'alphaMode':'BLEND','pbrMetallicRoughness':{'baseColorFactor':[.72,.90,.97,1],'metallicFactor':0,'roughnessFactor':.75},
    'emissiveFactor':[.075,.14,.17]})

def ribbon(name, arms, max_opacity, section_width, inward=False):
    positions=[]; colors=[]; indices=[]
    for arm in arms:
        start=len(positions)
        for k,(x,z) in enumerate(arm):
            shape=math.sin(math.pi*k/(len(arm)-1))**.7
            for edge in [-1,0,1]:
                positions.append([x,0,z+edge*section_width*(.13+.87*shape)])
                colors.append([.58,.81,.88,max_opacity*shape if edge==0 else 0])
        for i in range(len(arm)-1):
            for j in [0,1]:
                a=start+i*3+j
                indices.extend([a,a+3,a+4,a,a+4,a+1])
    if inward: positions=[[z,y,-x] for x,y,z in positions]
    return primitive(name,positions,indices,foam_material,colors)

wake_indices=[]
for i,name in enumerate(plan['wake']):
    wings=[[[ -.22*u,sign*(.028+.100*u**1.25)] for u in np.linspace(0,1,17)] for sign in (-1,1)]
    index=append('nodes',{'name':name,'mesh':ribbon(name,wings,.47-.08*i,.008+.0015*i,True)})
    wake_indices.append(index)
    scene['nodes'].append(index)
ripple_name=plan['ripple']
arcs=[]
for sign in (-1,1):
    arcs.append([[sign*.09*u,.005+.062*math.sin(math.pi*u*.83)] for u in np.linspace(0,1,17)])
ripple_index=append('nodes',{'name':ripple_name,'mesh':ribbon(ripple_name,arcs,.52,.007)})
scene['nodes'].append(ripple_index)

def camera_quaternion(eye,target):
    vz=np.asarray(eye)-target; vz/=np.linalg.norm(vz)
    vx=np.cross([0,1,0],vz); vx/=np.linalg.norm(vx)
    vy=np.cross(vz,vx)
    m=np.column_stack([vx,vy,vz])
    # These views have trace > -1; the positive scalar covers both.
    w=math.sqrt(1+np.trace(m))/2
    return [(m[2,1]-m[1,2])/(4*w),(m[0,2]-m[2,0])/(4*w),(m[1,0]-m[0,1])/(4*w),w]

cameras=[]
for label,eye,aim,fov in [
    ('Boat Landing · visitor oblique',plan['camera']['eye'],plan['camera']['aim'],plan['camera']['verticalFov']),
    ('Boat Landing · waterline detail',[4.45,1.04,-6.40],[4.74,.873,-6.76],51)]:
    camera=append('cameras',{'name':label,'type':'perspective','perspective':{
        'yfov':math.radians(fov),'znear':.035,'zfar':30}})
    node=append('nodes',{'name':label,'camera':camera,'translation':eye,'rotation':camera_quaternion(eye,aim)})
    scene['nodes'].append(node)
    cameras.append({'name':label,'eyeM':eye,'targetM':aim,'verticalFov':fov})

doc['animations']=[]
common_time=values(np.arange(plan['seconds']*plan['fps']+1)/plan['fps'],'SCALAR')

def path(clip,node,name,keys):
    keys=np.asarray(keys,dtype='<f4')
    if np.all(keys==keys[0]):
        doc['nodes'][node][name]=keys[0].tolist()
        return
    sampler=len(clip['samplers'])
    clip['channels'].append({'sampler':sampler,'target':{'node':node,'path':name}})
    clip['samplers'].append({'input':common_time,'output':values(keys,'VEC3'),'interpolation':'LINEAR'})
    doc['nodes'][node].setdefault(name,keys[0].tolist())

for state,frames in motion['samples'].items():
    clip={'name':state,'samplers':[],'channels':[],'extras':{'illustrative':True,
        'progress':'action time = progress × 14 s','state':state,'positionDriven':True}}
    path(clip,boat_index,'translation',[f['boat'] for f in frames])
    for id in landing_cells:
        tx,_,tz=doc['nodes'][cells[id]]['translation']
        path(clip,cells[id],'translation',[[tx,f['cells'][id],tz] for f in frames])
    for floe in floes:
        name=floe['name']
        path(clip,root_names[name],'translation',[f['floes'][name] for f in frames])
    for index,node in enumerate(wake_indices):
        for prop in ['position','scale']:
            path(clip,node,'translation' if prop=='position' else 'scale',[f['wake'][index][prop] for f in frames])
    for prop in ['position','scale']:
        path(clip,ripple_index,'translation' if prop=='position' else 'scale',[f['ripple'][prop] for f in frames])
        path(clip,board_index,'translation' if prop=='position' else 'scale',[f['gangway'][prop] for f in frames])
    doc['animations'].append(clip)

# Keep only displayed meshes and references. Repack after dropping the original long takes.
def compact(items, indices):
    order=sorted(indices)
    return [items[i] for i in order],{old:new for new,old in enumerate(order)}

pending=list(scene['nodes'])
reachable=set()
while pending:
    index=pending.pop()
    if index in reachable: continue
    reachable.add(index)
    pending.extend(doc['nodes'][index].get('children',[]))
doc['nodes'],node_map=compact(doc['nodes'],reachable)
scene['nodes']=[node_map[i] for i in scene['nodes']]
for node in doc['nodes']:
    if 'children' in node: node['children']=[node_map[i] for i in node['children']]
doc['meshes'],mesh_map=compact(doc['meshes'],{n['mesh'] for n in doc['nodes'] if 'mesh' in n})
for node in doc['nodes']:
    if 'mesh' in node: node['mesh']=mesh_map[node['mesh']]
geometry=[p for m in doc['meshes'] for p in m['primitives']]
references={i for p in geometry for i in [*p['attributes'].values(),p['indices']]}
for clip in doc['animations']:
    for channel in clip['channels']: channel['target']['node']=node_map[channel['target']['node']]
    for s in clip['samplers']: references.update([s['input'],s['output']])
doc['accessors'],data_map=compact(doc['accessors'],references)
for p in geometry:
    p['attributes']={k:data_map[i] for k,i in p['attributes'].items()}
    p['indices']=data_map[p['indices']]
for clip in doc['animations']:
    for s in clip['samplers']:
        for key in ['input','output']: s[key]=data_map[s[key]]
view_users=doc['accessors']+doc['images']
doc['bufferViews'],view_map=compact(doc['bufferViews'],{a['bufferView'] for a in view_users})
for user in view_users:
    user['bufferView']=view_map[user['bufferView']]
packed=bytearray()
for view in doc['bufferViews']:
    pos=view.get('byteOffset',0)
    packed.extend(b'\0'*(-len(packed)%4))
    view['byteOffset']=len(packed)
    packed.extend(binary[pos:pos+view['byteLength']])
packed.extend(b'\0'*(-len(packed)%4))
doc['buffers'][0]['byteLength']=len(packed)
doc['asset']['extras']={'title':'ANT-021 · Boat Landing · Bay F','scope':'Illustrative inward entry with resized exact native tender, low landing ice and review-only sill aperture.',
    'reviewFocusSha256':focus_sha,'nativeVesselSourceSha256':native_sha,'landingCells':landing_cells,
    'waterDatumM':plan['water'],'testBedM':plan['bed'],'stateProfiles':motion['states'],'cameras':cameras}
head=json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode()
head+=b' '*(-len(head)%4)
total=28+len(head)+len(packed)
assert total<25_000_000,total
args.out.parent.mkdir(parents=True,exist_ok=True)
args.out.write_bytes(struct.pack('<5I',0x46546c67,2,total,len(head),0x4e4f534a)+head+
    struct.pack('<II',len(packed),0x004e4942)+packed)

# The hull is rotated 90 degrees around vertical and uniformly scaled.
hull=doc['nodes'][node_map[ship_parts['Rear Hull']]]
native_hull=raw_bounds(doc,hull)
hull_bounds=np.array([[native_hull[0][2],native_hull[0][1],-native_hull[1][0]],
    [native_hull[1][2],native_hull[1][1],-native_hull[0][0]]])*plan['vesselScale']
shore=[(n['name'],raw_bounds(doc,n)) for n in doc['nodes'] if n.get('name') in cells and n['name'] not in landing_cells]
draft=plan['water']-(plan['start'][1]+hull_bounds[0][1])
bed_gap=plan['start'][1]+hull_bounds[0][1]-plan['bed']
assert math.isclose(draft,.02972,abs_tol=1e-6)
assert bed_gap>.033
assert math.isclose(float(hull_bounds[1][2]-hull_bounds[0][2]),plan['length'],abs_tol=1e-6)
assert math.isclose(float(hull_bounds[1][0]-hull_bounds[0][0]),plan['beam'],abs_tol=1e-6)
start_lo=hull_bounds[0]+plan['start']
stop_hi=hull_bounds[1]+plan['stop']
stop_lo=hull_bounds[0]+plan['stop']
front_z=plan['entryBoundary'][2]
assert start_lo[2]>front_z+.08, start_lo
assert stop_hi[2]<front_z-.02, stop_hi
sill_side_margins=[start_lo[0]-opening_left,opening_right-stop_hi[0]]
assert min(sill_side_margins)>.039
assert stop_lo[2]-landing['frontZ']>.0045
assert plan['bed']>points[:,1].min()

def sep(lo,hi,other_lo,other_hi):
    return float(np.linalg.norm(np.maximum(0,np.maximum(other_lo-hi,lo-other_hi))))

def nearest_swept(frames):
    measured={'selectedCellM':float('inf'),'otherCellsM':float('inf'),'brashM':float('inf'),
              'landingShelfM':float('inf'),'retainedSillM':float('inf')}
    per_cell={id:float('inf') for id in landing_cells}
    furthest_brash=0
    shelf_lo=np.min(np.array([
        landing_lo,[landing['left'],.849,landing['frontZ']]
    ]),axis=0)
    sill_tris=np.asarray(gate_vertices).reshape(-1,3,3)
    sill_min=sill_tris.min(axis=1); sill_max=sill_tris.max(axis=1)
    for prev,frame in zip(frames,frames[1:]):
        lo=hull_bounds[0]+np.minimum(prev['boat'],frame['boat'])
        hi=hull_bounds[1]+np.maximum(prev['boat'],frame['boat'])
        for id in landing_cells:
            low,high=map(np.asarray,layout['cells'][id])
            low=low+[0,min(prev['cells'][id],frame['cells'][id]),0]
            high=high+[0,max(prev['cells'][id],frame['cells'][id]),0]
            per_cell[id]=min(per_cell[id],sep(lo,hi,low,high))
        measured['landingShelfM']=min(measured['landingShelfM'],sep(lo,hi,shelf_lo,landing_hi))
        measured['retainedSillM']=min(measured['retainedSillM'],min(sep(lo,hi,l,h) for l,h in zip(sill_min,sill_max)))
        for floe in floes:
            now=np.asarray(frame['floes'][floe['name']]); old=np.asarray(prev['floes'][floe['name']])
            rad=floe['radius']
            measured['brashM']=min(measured['brashM'],sep(lo,hi,np.minimum(now,old)-rad,np.maximum(now,old)+rad))
            furthest_brash=max(furthest_brash,float(np.linalg.norm(now-floe['position'])))
    swept_lo=hull_bounds[0]+np.minimum(frames[0]['boat'],frames[-1]['boat'])
    swept_hi=hull_bounds[1]+np.maximum(frames[0]['boat'],frames[-1]['boat'])
    for _, (lo,hi) in shore:
        measured['otherCellsM']=min(measured['otherCellsM'],sep(swept_lo,swept_hi,lo,hi))
    measured['selectedCellM']=per_cell[plan['cell']]
    return measured,per_cell,furthest_brash

measure={}
for state,frames in motion['samples'].items():
    clearances,per_cell,displacement=nearest_swept(frames)
    assert min(per_cell.values())>.011, (state,per_cell)
    assert clearances['otherCellsM']>.010, (state,clearances)
    assert clearances['brashM']>.008, (state,clearances)
    assert clearances['landingShelfM']>.0045, (state,clearances)
    assert clearances['retainedSillM']>.034, (state,clearances)
    sample_frames=[0,126,210,294,420]
    final=frames[-1]['gangway']
    assert math.isclose(final['position'][0],plan['stop'][0])
    assert math.isclose(stop_lo[2]-final['position'][2],.002,abs_tol=1e-8)
    assert final['position'][2]-.041<landing['frontZ']
    assert .0001<final['position'][1]-landing['top']<.001
    measure[state]={'sweptMinClearance':clearances,'landingIceGapsM':per_cell,
      'largestBrashDisplacementM':displacement,
      'motionSamples':{str(i/plan['fps']):{'boat':frames[i]['boat'],
        'iceCrownM':{id:layout['cells'][id][1][1]+frames[i]['cells'][id] for id in landing_cells},
        'wakeWidthScale':frames[i]['wake'][0]['scale'][0],
        'brash08X':frames[i]['floes']['Act1_Brash_Ice_08'][0],
        'boardExtension':frames[i]['gangway']['scale'][2]} for i in sample_frames},
      'landingIceTravelM':{id:frames[0]['cells'][id]-frames[-1]['cells'][id] for id in landing_cells}}
    actual=next(c for c in doc['animations'] if c['name']==state)
    assert {doc['nodes'][ch['target']['node']]['name'] for ch in actual['channels']}&set(cells)==set(landing_cells)
assert measure['Strong Wake']['motionSamples']['9.8']['iceCrownM'][plan['cell']] < measure['Sheltered Passage']['motionSamples']['9.8']['iceCrownM'][plan['cell']]-.010
assert measure['Strong Wake']['motionSamples']['9.8']['wakeWidthScale'] > measure['Sheltered Passage']['motionSamples']['9.8']['wakeWidthScale']+.3
assert len([n for n in doc['nodes'] if n.get('name') in cells])==800
receipt={'scope':'Illustrative Boat Landing in Bay F. Exact validation of the stated digital fit, with review-only entrance geometry.',
    'previousLateralTestGitCommit':'306ae971457221fbb22f1fa8c168cfa1218ea537',
    'asset':{'file':args.out.name,'bytes':args.out.stat().st_size,'sha256':hashlib.sha256(args.out.read_bytes()).hexdigest()},
    'focusSourceSha256':focus_sha,'nativeSourceSha256':native_sha,'nativeVesselParts':list(ship_parts),
    'staticOtherAddresses':797,'testedFramesPerState':421,'testedInterpolationIntervalsPerState':420,'layout':layout,
    'plan':plan,'laneBedBoundsM':bed_extents,'waterDepthM':plan['water']-plan['bed'],'draftM':draft,
    'minHullToModeledBedM':bed_gap,'states':motion['states'],'measurements':measure,'cameras':cameras,
    'opening':{'originalSillZM':[-6.694,-6.682],'frontPlaneZM':front_z,'channelX':plan['gate'],
      'cutSourceTriangles':len(modified),'otherwiseRetainedSourceTriangles':len(retained),
      'sillSideMarginsM':sill_side_margins,'bowStartsAheadOfFrontPlaneM':float(start_lo[2]-front_z),
      'sternAtStopBehindFrontPlaneM':float(front_z-stop_hi[2])},
    'landingBoard':{'startProgress':.92,'gapToHullM':.002,'bottomOverShelfM':.0003,
      'scope':'Visual transition toward the shelf; digitally separated contact surfaces.'}}
args.out.with_name('receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
print(json.dumps({'asset':receipt['asset'],'clearances':{n:r['sweptMinClearance'] for n,r in measure.items()},
    'cells':len(cells),'clips':[c['name'] for c in doc['animations']]}))
