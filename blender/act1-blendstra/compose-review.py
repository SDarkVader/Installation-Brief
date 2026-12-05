from pathlib import Path
import hashlib, json, re, struct, sys
from io import BytesIO
from PIL import Image
import numpy as np

if len(sys.argv) not in (3, 4) or len(sys.argv) == 4 and sys.argv[3] not in ('--lite','--focus','--readable'):
    raise SystemExit('Usage: python compose-review.py INPUT_DIR OUTPUT.glb [--lite|--focus|--readable]')
lite = len(sys.argv) == 4
readable = lite and sys.argv[3] == '--readable'
focus = readable or lite and sys.argv[3] == '--focus'
data=Path(sys.argv[1])
dst=Path(sys.argv[2])
native='7b94eec6977cd830f39eeac7cf5139e43dd49ab802006f423a3f76e0ba4a8f71'
metadata=json.loads((data/'act1-ice.json').read_bytes())
model=(data/'ant021-source.glb').read_bytes()
assert hashlib.sha256(model).hexdigest()==metadata['sourceGlbSha256']
jsonlen=struct.unpack_from('<I',model,12)[0]
doc=json.loads(model[20:20+jsonlen])
binary=bytearray(model[28+jsonlen:])
corners=np.fromfile(data/'act1-ice-mesh.f32',dtype='<f4').reshape(-1,11)
motion=np.fromfile(data/'act1-ice-motion.f32',dtype='<f4').reshape(metadata['samples'],metadata['cellCount'])
reel=json.loads((data/'articulation-reel.json').read_bytes())
reel_motion=np.fromfile(data/'articulation-reel.f32',dtype='<f4').reshape(len(reel['clocks']),metadata['cellCount'])
assert metadata['fps']==30 and len(metadata['cells'])==800 and np.all(np.any(motion!=0,axis=0))

def accessor(values, component, kind, target=None, bounded=False, normalized=False):
    start=len(binary)
    if start%4:
        binary.extend(b'\0'*(4-start%4))
        start=len(binary)
    block=np.ascontiguousarray(values).tobytes()
    binary.extend(block)
    view={'buffer':0,'byteOffset':start,'byteLength':len(block)}
    if target: view['target']=target
    vi=len(doc['bufferViews']); doc['bufferViews'].append(view)
    entry={'bufferView':vi,'count':len(values),'componentType':component,'type':kind}
    if bounded:
        entry['min']=np.asarray(values).reshape(len(values),-1).min(axis=0).tolist()
        entry['max']=np.asarray(values).reshape(len(values),-1).max(axis=0).tolist()
    if normalized: entry['normalized']=True
    ai=len(doc['accessors']); doc['accessors'].append(entry)
    return ai

def texcoords(v):
    if isinstance(v,dict):
        for k,value in v.items():
            if k=='texCoord' and type(value) is int and value<0: v[k]=0
            else: texcoords(value)
    elif isinstance(v,list):
        for x in v: texcoords(x)

texcoords(doc['materials'])
# Prepared GLB import expects a core texture.source. Preserve decoded WebP
# colour and alpha losslessly using a standard embedded PNG.
for texture in doc['textures']:
    ext=texture.get('extensions',{})
    if 'EXT_texture_webp' in ext:
        texture['source']=ext.pop('EXT_texture_webp')['source']
        if not ext: texture.pop('extensions')
for image in doc['images']:
    if image['mimeType']=='image/webp' or lite:
        view=doc['bufferViews'][image['bufferView']]
        begin=view.get('byteOffset',0)
        cast=Image.open(BytesIO(binary[begin:begin+view['byteLength']]))
        png=BytesIO()
        if lite:
            limit = 512 if any(word in image.get('name','').lower() for word in ('blueice-base','fixed scenic')) else 256
            if focus: limit = 192 if limit == 512 else 96
            cast.thumbnail((limit,limit),Image.Resampling.LANCZOS)
        cast.save(png,format='PNG',optimize=True)
        payload=png.getvalue()
        binary.extend(b'\0'*((-len(binary))%4))
        view['byteOffset']=len(binary); view['byteLength']=len(payload)
        binary.extend(payload)
        image['mimeType']='image/png'
for k in ['extensionsUsed','extensionsRequired']:
    if 'EXT_texture_webp' in doc.get(k,[]):doc[k].remove('EXT_texture_webp')
scene=doc['scenes'][doc.get('scene',0)]
cliff=next(n for n in doc['nodes'] if n['name']=='Act1_Stationary_Ice_Cliff')
stale=re.compile(r'^(?:E_Frag_0[1-4](?:_|$)|Act1_E_Water_Ripple_|Act1_Caption_|Act1_E_Backdrop_Response$|Act1_Stationary_Ice_Cliff$)')
cutaway_names={'Continuous ceiling • visitor view','Fitted section • oblique glacial cuts in mineral till',
               'Cornice • pale fascia','Cornice • shadow cove underside','Cornice • tucked warm source'}
old={i for i,n in enumerate(doc['nodes']) if stale.search(n.get('name','')) or n.get('name') in cutaway_names}
if focus:
    # The focused viewer keeps the fitted floor, cliff-edge water and coastal
    # references. The complete scene remains available as the source artifact.
    keep_names={
        'Fitted floor • flush lead etching','Act1_Level_Water_Surface','Act1_Water_Basin',
        'Act1_Rear_Continuous_Backdrop','Act1_Rear_Archive_Opal_Reveal','Act1_Rear_Caption_Rail',
        'Panorama_Picture','Picture lower edge','Picture upper edge',
        'AGY_CarvedWall_E01','AGY_CarvedWall_E02','AGY_CarvedWall_W01',
        'Act1_Archive_Headrail','Act1_Archive_Lower_Sill','Act1_Archive_Opal_Reveal','Act1_Archive_Sill_Lip',
    }
    for i,node in enumerate(doc['nodes']):
        if 'mesh' not in node or node.get('name') in keep_names or node.get('name','').startswith('Act1_Brash_Ice_'):
            continue
        if node.get('children'): node.pop('mesh',None)
        else: old.add(i)

scene['nodes']=[i for i in scene['nodes'] if i not in old]
for node in doc['nodes']:
    if 'children' in node:
        node['children']=[i for i in node['children'] if i not in old]
        if not node['children']: del node['children']

source_mat=doc['materials'][doc['meshes'][cliff['mesh']]['primitives'][0]['material']]
material=json.loads(json.dumps(source_mat))
material['name']='ANT-021 · articulated ice · source finish'
def first_uv(v):
    if isinstance(v,dict):
        if 'texCoord' in v: v['texCoord']=0
        for x in v.values(): first_uv(x)
    elif isinstance(v,list):
        for x in v: first_uv(x)
first_uv(material)
if focus:
    material={'name':'ANT-021 · articulation ice','doubleSided':True,
              'pbrMetallicRoughness':{'baseColorFactor':[.39,.64,.77,1],
                                      'metallicFactor':0,'roughnessFactor':.8}}
mat=len(doc['materials']); doc['materials'].append(material)
scene['nodes'].append(len(doc['nodes']))
ice_root={'name':'ANT-021 · 800 editable addresses A–H','children':[]}
doc['nodes'].append(ice_root)
bay_groups={}
for bay in 'ABCDEFGH':
    bay_groups[bay]={'name':f'Bay {bay} · 100 addresses','children':[]}
    ice_root['children'].append(len(doc['nodes']))
    doc['nodes'].append(bay_groups[bay])

def flat_window(values, anchor_frames=()):
    changed=np.any(values[1:]!=values[:-1],axis=1)
    keep=np.r_[True,changed] | np.r_[changed,True]
    keep[np.asarray(anchor_frames,dtype=int)]=True
    return np.flatnonzero(keep)

frames=flat_window(motion, [0,21*30,184*30])
main_input=accessor(frames.astype('<f4')/30,5126,'SCALAR',bounded=True)
open_count=np.searchsorted(frames,21*30,side='right')
master_access=doc['accessors'][main_input]
doc['accessors'].append({**master_access,'count':int(open_count),'max':[21.]})
open_input=len(doc['accessors'])-1
reel_clocks=np.array(reel['clocks'],dtype='<f4')
if focus and not readable:
    take=[]
    for marker in reel['cues']:
        selected=np.flatnonzero((reel_clocks>=marker['reelStart']) & (reel_clocks<=marker['reelEnd']))
        take.extend(selected[::2])
        if take[-1]!=selected[-1]: take.append(selected[-1])
    reel_clocks=reel_clocks[take]
    reel_motion=reel_motion[take]
reel_input=accessor(reel_clocks,5126,'SCALAR',bounded=True)
cap_cells={row['id']:index for index,row in enumerate(metadata['cells']) if row['cap']}
cap_offsets=motion[98*30:118*30+1][:,list(cap_cells.values())]
cap_frames=flat_window(cap_offsets,[0,20*30])
cap_input=accessor(cap_frames.astype('<f4')/30,5126,'SCALAR',bounded=True)

clips=[
 {'name':'Act 1 · exact 00:00–03:04 · 800 ice tracks','channels':[],'samplers':[]},
 {'name':'Bay E · all three 48 mm releases · 01:38–01:58','channels':[],'samplers':[]},
 {'name':'Opening coast · full 800-piece field','channels':[],'samplers':[]},
 {'name':'Eight scenes · 800 per scene · 6 fps review reel','channels':[],'samplers':[],'extras':{'sourceScenes':reel['cues'],'reviewSamplingFps':6}},
]

def channel(clip, node, ti, vi):
    clip['channels'].append({'sampler':len(clip['samplers']),'target':{'node':node,'path':'translation'}})
    clip['samplers'].append({'input':ti,'output':vi,'interpolation':'LINEAR'})

def motion_review(clocks, samples):
    scale = 3
    maximum, minimum = .035, -.050
    depth = np.array([-cell['origin'][1] for cell in metadata['cells']])
    inland = (depth.max() - depth) / np.ptp(depth)
    delay = .15 + .95 * inland ** .72
    finish = delay + 1.5 + .35 * inland

    def ease(progress):
        progress = np.clip(progress, 0, 1)
        return progress ** 2 * (3 - 2 * progress)

    opening_clock = np.unique(np.r_[np.arange(0, 4.0, 1 / 24), 4.0])
    seconds = opening_clock[:, None]
    collapse = ease((seconds - delay) / (finish - delay))
    restore = ease((seconds - finish - .32) / .48)
    opening = (maximum + (minimum - maximum) * collapse) * (1 - restore)
    parts = [opening]
    review_clocks = [opening_clock]
    cues = []
    cursor = 4.25
    durations = (4.0, 3.2, 4.8, 3.4, 4.0, 3.0, 3.6, 5.0)
    for cue, duration in zip(reel['cues'], durations, strict=True):
        selected = (clocks >= cue['reelStart']) & (clocks <= cue['reelEnd'])
        offsets = samples[selected]
        assert np.all(np.any(offsets != 0, axis=0)), cue['id']
        fraction = (clocks[selected] - cue['reelStart']) / (cue['reelEnd'] - cue['reelStart'])
        review_clocks.append(cursor + duration * fraction)
        parts.append(offsets)
        cues.append({**cue, 'previewStart': cursor, 'previewEnd': cursor + duration})
        cursor += duration + .3

    # Close the loop at the same high pose the viewer sees at the beginning.
    reset = np.linspace(0, 1, 19)
    review_clocks.append(cursor + reset * .75)
    parts.append(np.broadcast_to(maximum * ease(reset[:, None]), (len(reset), len(depth))))
    frames = np.concatenate(review_clocks).astype('<f4')
    offsets = (np.vstack(parts) * scale).astype('<f4')
    assert np.all(np.diff(frames) > 0)
    assert np.array_equal(offsets[0], offsets[-1])
    assert np.all(np.isclose(offsets.min(axis=0), minimum * scale))
    assert np.all(np.isclose(offsets.max(axis=0), maximum * scale))
    return frames, offsets, {
        'travelDisplayScale': scale, 'illustrativeOnly': True,
        'sourceRangeM': [minimum, maximum], 'shownRangeM': [minimum * scale, maximum * scale],
        'coastCollapse': {'startAtMax': 0, 'shoreAtMin': float(finish.min()),
                          'inlandAtMin': float(finish.max()), 'returnsBy': 4.0},
        'sourceScenes': cues,
    }

if focus:
    clips[3]['name']='Eight scenes · 800 per scene · 3 fps review reel'
    clips[3]['extras']['reviewSamplingFps']=3
if readable:
    reel_clocks, reel_motion, review_details = motion_review(reel_clocks, reel_motion)
    clips[3]['name'] = 'Coast collapse and 8 scenes · 800 cells · illustrative 3× travel'
    clips[3]['extras'] = review_details
for i,cell in enumerate(metadata['cells']):
    x,y,_=cell['origin']; pivot=np.array([x,0,-y],dtype='<f4')
    data_slice=corners[cell['startsAt']:cell['startsAt']+cell['count']]
    # Weld identical render attributes only. Each original triangle retains
    # its exact position, split normal, texture coordinate and vertex tint.
    packed=data_slice[:,:3] if focus else np.column_stack((data_slice[:,:8],np.round(np.clip(data_slice[:,8:11],0,1)*255)))
    unique,inverse=np.unique(packed,axis=0,return_inverse=True)
    pos=unique[:,[0,2,1]].astype('<f4'); pos[:,2]*=-1; pos-=pivot
    attrs={'POSITION':accessor(pos,5126,'VEC3',34962,bounded=True)}
    if not focus:
        normals=unique[:,[3,5,4]].astype('<f4'); normals[:,2]*=-1
        color=np.column_stack((unique[:,8:11],np.full(len(unique),255))).astype(np.uint8)
        attrs.update({'NORMAL':accessor(normals,5126,'VEC3',34962),
            'TEXCOORD_0':accessor(unique[:,6:8].astype('<f4'),5126,'VEC2',34962),
            'COLOR_0':accessor(color,5121,'VEC4',34962,normalized=True)})
    idx=accessor(inverse.astype('<u2'),5123,'SCALAR',34963)
    mesh=len(doc['meshes'])
    doc['meshes'].append({'name':cell['id'],'primitives':[{'attributes':attrs,'indices':idx,'material':mat}]})
    n=len(doc['nodes']); bay_groups[cell['bay']]['children'].append(n)
    doc['nodes'].append({'name':cell['id'],'mesh':mesh,'translation':pivot.tolist(),'extras':{'ANT-021 address':cell['id'],'waterEntryCap':cell['cap']}})
    def translation(values):
        v=np.tile(pivot,(len(values),1)); v[:,1]=values; return v
    if focus:
        if not readable:
            keys=flat_window(motion[:,i:i+1])
            times=accessor(keys.astype('<f4')/30,5126,'SCALAR',bounded=True)
            channel(clips[0],n,times,accessor(translation(motion[keys,i]),5126,'VEC3'))
        keys=flat_window(reel_motion[:,i:i+1])
        times=accessor(reel_clocks[keys],5126,'SCALAR',bounded=True)
        channel(clips[3],n,times,accessor(translation(reel_motion[keys,i]),5126,'VEC3'))
    else:
        full_output=accessor(translation(motion[frames,i]),5126,'VEC3')
        channel(clips[0],n,main_input,full_output)
        doc['accessors'].append({**doc['accessors'][full_output],'count':int(open_count)})
        channel(clips[2],n,open_input,len(doc['accessors'])-1)
        channel(clips[3],n,reel_input,accessor(translation(reel_motion[:,i]),5126,'VEC3'))
        if cell['cap']:
            channel(clips[1],n,cap_input,accessor(translation(motion[98*30+cap_frames,i]),5126,'VEC3'))

doc['animations']=[clips[3]] if readable else [clips[0],clips[3]] if focus else [clips[0],clips[1],clips[3]] if lite else clips
doc['asset']['extras']={'nativeBlenderSha256':native,'glbSourceSha256':metadata['sourceGlbSha256'],
                       'Act1Seconds':184,'Act1SampleFps':30,'waterDatumM':.86,'cutawayHidden':sorted(cutaway_names),
                       'note':'Prepared for private inspection. Scenic film, live water shader and audio remain in the installation viewer.'}
if readable:
    doc['asset']['extras']['motionReview'] = review_details
if lite:
    # Retain the rendered room/cutaway and animation dependencies while dropping
    # the inaccessible legacy fixtures and superseded static cliff buffers.
    def compact(items, indices):
        ordered = sorted(indices)
        return [items[i] for i in ordered], {value: i for i, value in enumerate(ordered)}

    pending = [i for preview_scene in doc['scenes'] for i in preview_scene['nodes']]
    enabled = set()
    while pending:
        index = pending.pop()
        if index not in enabled:
            enabled.add(index)
            pending.extend(doc['nodes'][index].get('children', []))
    doc['nodes'], node_map = compact(doc['nodes'], enabled)
    for preview_scene in doc['scenes']:
        preview_scene['nodes'] = [node_map[i] for i in preview_scene['nodes']]
    for node in doc['nodes']:
        node['children'] = [node_map[i] for i in node['children']] if 'children' in node else []
        if not node['children']:
            node.pop('children', None)
    doc['meshes'], mesh_map = compact(doc['meshes'], {node['mesh'] for node in doc['nodes'] if 'mesh' in node})
    for node in doc['nodes']:
        if 'mesh' in node:
            node['mesh'] = mesh_map[node['mesh']]

    accessors = set()
    primitives = [primitive for m in doc['meshes'] for primitive in m['primitives']]
    for primitive in primitives:
        accessors.update(primitive['attributes'].values())
        if 'indices' in primitive:
            accessors.add(primitive['indices'])
        for target in primitive.get('targets', []):
            accessors.update(target.values())
    for clip in doc['animations']:
        for ch in clip['channels']:
            ch['target']['node'] = node_map[ch['target']['node']]
        for sampler in clip['samplers']:
            accessors.update((sampler['input'], sampler['output']))
    doc['accessors'], access_map = compact(doc['accessors'], accessors)
    for primitive in primitives:
        primitive['attributes'] = {k: access_map[v] for k, v in primitive['attributes'].items()}
        if 'indices' in primitive:
            primitive['indices'] = access_map[primitive['indices']]
        if 'targets' in primitive:
            primitive['targets'] = [{k: access_map[v] for k, v in target.items()} for target in primitive['targets']]
    for clip in doc['animations']:
        for sampler in clip['samplers']:
            for key in ('input','output'):
                sampler[key] = access_map[sampler[key]]

    view_users = doc['accessors'] + doc['images']
    assert all('sparse' not in a for a in doc['accessors'])
    doc['bufferViews'], view_map = compact(doc['bufferViews'], {a['bufferView'] for a in view_users if 'bufferView' in a})
    for user in view_users:
        if 'bufferView' in user:
            user['bufferView'] = view_map[user['bufferView']]
    chunks = bytearray()
    for view in doc['bufferViews']:
        start = view.get('byteOffset', 0)
        chunks.extend(b'\0' * (-len(chunks) % 4))
        view['byteOffset'] = len(chunks)
        chunks.extend(binary[start:start + view['byteLength']])
    binary = chunks
    doc['asset']['extras']['previewTextures'] = '96 px; key images 192 px' if focus else '256 px maximum; glacier colour and scenic reference up to 512 px'
    if focus:
        doc['asset']['extras']['viewScope'] = 'Focused articulated shore cutaway; visible room context limited to native fitted floor, panorama, rear backdrop, water and retained scenic anchors'

while len(binary)%4: binary.append(0)
doc['buffers'][0]['byteLength']=len(binary)
body=json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode('utf8')
body+=b' '*((-len(body))%4)
total=28+len(body)+len(binary)
with dst.open('wb') as file:
    file.write(struct.pack('<III',0x46546c67,2,total))
    file.write(struct.pack('<II',len(body),0x4e4f534a)); file.write(body)
    file.write(struct.pack('<II',len(binary),0x004e4942)); file.write(binary)
with dst.open('rb') as file: digest=hashlib.file_digest(file,'sha256').hexdigest()
print(json.dumps({'bytes':total,'sha256':digest,'nodes':len(doc['nodes']),'motionFrames':len(frames),'reelFrames':len(reel_motion),'animations':[(c['name'],len(c['channels'])) for c in doc['animations']]}))
