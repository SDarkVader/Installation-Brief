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
layout={'cell':[v.tolist() for v in cell_bounds],'floes':floes}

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
boat['translation']=[plan['startX'],plan['y'],plan['z']]
tx, _, tz=target['translation']
target['translation'][1]=plan['cellRaised']
target['extras'].update({'illustrativeShallowBayGate':True,'initialOffsetM':plan['cellRaised']})
source_mat=doc['materials'][doc['meshes'][target['mesh']]['primitives'][0]['material']]
accent=copy.deepcopy(source_mat)
accent['name']='Bay F · selected shallow ice cell'
accent['pbrMetallicRoughness']['baseColorFactor']=[.23,.64,.74,1]
accent['emissiveFactor']=[.025,.074,.088]
for primitive in doc['meshes'][target['mesh']]['primitives']:
    primitive['material']=append('materials',accent)

def primitive(name, verts, triangles, material, colors=None):
    attrs={'POSITION':values(verts,'VEC3',target=34962)}
    if colors is not None: attrs['COLOR_0']=values(colors,'VEC4',target=34962,bounded=False)
    return append('meshes',{'name':name,'primitives':[{'attributes':attrs,
        'indices':values(triangles,'SCALAR',dtype='<u2',target=34963),'material':material}]})

bed_material=append('materials',{'name':'Illustrative shallow lane · depth datum','doubleSided':True,
    'pbrMetallicRoughness':{'baseColorFactor':[.14,.20,.21,1],'metallicFactor':0,'roughnessFactor':.83}})
bed_extents=[[4.03,plan['bed'],-6.918],[5.15,plan['bed'],-6.716]]
(x0,y,z0),(x1,_,z1)=bed_extents
bed_mesh=primitive('Rehearsal depth datum',[[x0,y,z0],[x0,y,z1],[x1,y,z1],[x1,y,z0]],[0,1,2,0,2,3],bed_material)
bed_index=append('nodes',{'name':'Shallow Bay Bed · illustrative 82 mm depth','mesh':bed_mesh,
    'extras':{'depthM':plan['water']-y,'scope':'Modeled lane depth for simulation only'}})
scene['nodes'].append(bed_index)

foam_material=append('materials',{'name':'Diffuse ice-blue wake and shore ripple','doubleSided':True,
    'alphaMode':'BLEND','pbrMetallicRoughness':{'baseColorFactor':[.72,.90,.97,1],'metallicFactor':0,'roughnessFactor':.75},
    'emissiveFactor':[.075,.14,.17]})

def ribbon(name, arms, max_opacity, section_width):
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
    return primitive(name,positions,indices,foam_material,colors)

wake_indices=[]
for i,name in enumerate(plan['wake']):
    wings=[[[ -.22*u,sign*(.028+.100*u**1.25)] for u in np.linspace(0,1,17)] for sign in (-1,1)]
    index=append('nodes',{'name':name,'mesh':ribbon(name,wings,.47-.08*i,.008+.0015*i)})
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
    ('Shallow Bay · visitor oblique',[4.09,1.35,-6.00],[4.64,.99,-6.89],49),
    ('Shallow Bay · waterline detail',[4.44,1.13,-6.24],[4.72,.874,-6.90],48)]:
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
    path(clip,cells[plan['cell']],'translation',[[tx,f['cellY'],tz] for f in frames])
    for floe in floes:
        name=floe['name']
        path(clip,root_names[name],'translation',[f['floes'][name] for f in frames])
    for index,node in enumerate(wake_indices):
        for prop in ['position','scale']:
            path(clip,node,'translation' if prop=='position' else 'scale',[f['wake'][index][prop] for f in frames])
    for prop in ['position','scale']:
        path(clip,ripple_index,'translation' if prop=='position' else 'scale',[f['ripple'][prop] for f in frames])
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
doc['asset']['extras']={'title':'ANT-021 · illustrative Bay F shallow entry','scope':'Digital test of a single shoreline cell with native tender and static water.',
    'reviewFocusSha256':focus_sha,'nativeVesselSourceSha256':native_sha,'selectedCell':plan['cell'],
    'waterDatumM':plan['water'],'testBedM':plan['bed'],'stateProfiles':motion['states'],'cameras':cameras}
head=json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode()
head+=b' '*(-len(head)%4)
total=28+len(head)+len(packed)
assert total<25_000_000,total
args.out.parent.mkdir(parents=True,exist_ok=True)
args.out.write_bytes(struct.pack('<5I',0x46546c67,2,total,len(head),0x4e4f534a)+head+
    struct.pack('<II',len(packed),0x004e4942)+packed)

# Conservative separation uses source AABBs for the hull and every cell and
# full enclosing spheres for brash. All hull poses and linear key intervals follow the one lane.
hull=doc['nodes'][node_map[ship_parts['Rear Hull']]]
hull_bounds=raw_bounds(doc,hull)
shore=[(n['name'],raw_bounds(doc,n)) for n in doc['nodes'] if n.get('name') in cells and n['name']!=plan['cell']]
bed_gap=min(v[0]['boat'][1] for v in motion['samples'].values())+hull_bounds[0][1]-plan['bed']
draft=plan['water']-(plan['y']+hull_bounds[0][1])
assert math.isclose(draft,.057,abs_tol=1e-6)
assert bed_gap>.024
assert math.isclose(float(hull_bounds[1][0]-hull_bounds[0][0]),plan['length'],abs_tol=1e-6)
assert math.isclose(float(hull_bounds[1][2]-hull_bounds[0][2]),plan['beam'],abs_tol=1e-6)

def sep(lo,hi,other_lo,other_hi):
    return float(np.linalg.norm(np.maximum(0,np.maximum(other_lo-hi,lo-other_hi))))

def nearest_swept(frames, shore):
    distances={'selectedCellM':float('inf'),'otherCellsM':float('inf'),'brashM':float('inf')}
    furthest_brash=0
    for prev,frame in zip(frames,frames[1:]):
        lo=hull_bounds[0]+prev['boat']; hi=hull_bounds[1]+frame['boat']
        selected_lo=cell_bounds[0]+[0,min(prev['cellY'],frame['cellY']),0]
        selected_hi=cell_bounds[1]+[0,max(prev['cellY'],frame['cellY']),0]
        distances['selectedCellM']=min(distances['selectedCellM'],sep(lo,hi,selected_lo,selected_hi))
        for floe in floes:
            now=np.asarray(frame['floes'][floe['name']]); old=np.asarray(prev['floes'][floe['name']])
            rad=floe['radius']
            distances['brashM']=min(distances['brashM'],sep(lo,hi,np.minimum(now,old)-rad,np.maximum(now,old)+rad))
            furthest_brash=max(furthest_brash,float(np.linalg.norm(now-floe['position'])))
    whole_lo=hull_bounds[0]+frames[0]['boat']; whole_hi=hull_bounds[1]+frames[-1]['boat']
    for _, (lo,hi) in shore:
        distances['otherCellsM']=min(distances['otherCellsM'],sep(whole_lo,whole_hi,lo,hi))
    return distances,furthest_brash

measure={}
for state,frames in motion['samples'].items():
    clearances, displacement=nearest_swept(frames,shore)
    assert clearances['selectedCellM']>.011
    assert clearances['otherCellsM']>.010
    assert clearances['brashM']>.0075
    intended=[round(f['cellY'],8) for f in frames]
    sample_frames=[0,126,294,420]
    measure[state]={'sweptMinClearance':clearances,'largestBrashDisplacementM':displacement,
      'motionSamples':{str(i/plan['fps']):{'boat':frames[i]['boat'],'selectedCellOffsetM':frames[i]['cellY'],
        'selectedCellTopM':float(cell_bounds[1][1]+frames[i]['cellY']),
        'wakeWidthScale':frames[i]['wake'][0]['scale'][2],
        'brash08Z':frames[i]['floes']['Act1_Brash_Ice_08'][2]} for i in sample_frames},
      'selectedCellYTravelM':max(intended)-min(intended)}
    assert min(intended)+cell_bounds[1][1]<plan['water']
    actual=next(c for c in doc['animations'] if c['name']==state)
    assert {doc['nodes'][ch['target']['node']]['name'] for ch in actual['channels']}&set(cells)=={plan['cell']}
assert measure['Strong Wake']['motionSamples']['4.2']['selectedCellOffsetM'] < measure['Sheltered Passage']['motionSamples']['4.2']['selectedCellOffsetM']-.007
assert measure['Strong Wake']['motionSamples']['9.8']['wakeWidthScale'] > measure['Sheltered Passage']['motionSamples']['9.8']['wakeWidthScale']+.3
assert len([n for n in doc['nodes'] if n.get('name') in cells])==800
receipt={'scope':'Illustrative Bay F clearance rehearsal. Exact digital geometry, simulated depth.',
    'asset':{'file':args.out.name,'bytes':args.out.stat().st_size,'sha256':hashlib.sha256(args.out.read_bytes()).hexdigest()},
    'focusSourceSha256':focus_sha,'nativeSourceSha256':native_sha,'nativeVesselParts':list(ship_parts),
    'staticOtherAddresses':799,'testedFramesPerState':421,'testedInterpolationIntervalsPerState':420,'layout':layout,
    'plan':plan,'laneBedBoundsM':bed_extents,'waterDepthM':plan['water']-plan['bed'],'draftM':draft,
    'minHullToModeledBedM':bed_gap,'states':motion['states'],'measurements':measure,'cameras':cameras}
args.out.with_name('receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
print(json.dumps({'asset':receipt['asset'],'clearances':{n:r['sweptMinClearance'] for n,r in measure.items()},
    'cells':len(cells),'clips':[c['name'] for c in doc['animations']]}))
