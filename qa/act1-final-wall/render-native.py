"""Read-only Blender 5.2.3 background render of native frame 3811 with current Perspex geometry."""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def snapshot(objects):
    return {o.name: {'matrix': [list(row) for row in o.matrix_world], 'watts': o.data.energy,
                     'rgb': list(o.data.color), 'type': o.data.type, 'spotRadians': getattr(o.data, 'spot_size', None)}
            for o in objects}


def socket(tree, attribute):
    node = tree.nodes.new('ShaderNodeAttribute')
    node.attribute_name = attribute
    return node.outputs['Fac']


def mix(tree, factor, dry, wet):
    node = tree.nodes.new('ShaderNodeMixRGB')
    tree.links.new(factor, node.inputs[0])
    node.inputs[1].default_value = (*dry, 1)
    node.inputs[2].default_value = (*wet, 1)
    return node.outputs[0]


def scalar(tree, value, operation, constant):
    node = tree.nodes.new('ShaderNodeMath')
    node.operation = operation
    tree.links.new(value, node.inputs[0]); node.inputs[1].default_value = constant
    return node.outputs[0]


def add_perspex(scene, data):
    water_colour = data['water']['tint'].lstrip('#')
    tint = [int(water_colour[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    for sheet in data['sheets']:
        name = f"QA fitted Perspex · {sheet['mount']} · {sheet['layer']}"
        source = sheet['position']
        coords = [(source[i], -source[i + 2], source[i + 1]) for i in range(0, len(source), 3)]
        indices = sheet['index']
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(coords, [], [indices[i:i + 3] for i in range(0, len(indices), 3)])
        obj = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(obj)
        for field in ('wetness', 'shoreline'):
            attribute = mesh.attributes.new(field, 'FLOAT', 'POINT')
            attribute.data.foreach_set('value', sheet[field])
        for poly in mesh.polygons:
            poly.use_smooth = True
        layer = sheet['layer']
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        mesh.materials.append(mat)
        tree = mat.node_tree
        principled = tree.nodes.get('Principled BSDF')
        wet = socket(tree, 'wetness')
        line = socket(tree, 'shoreline')
        dry_rgb, water_scale, rough, transmission, dry_coverage, wet_coverage = {
            'blue': ((.025, .085, .25), .052, .26, .08, .92, .96),
            'clouded': ((.53, .65, .72), .23, .42, .23, .63, .40),
            'clear': ((.72, .86, .94), .34, .125, .83, .29, .42),
        }[layer]
        base = mix(tree, wet, dry_rgb, tuple(channel * water_scale for channel in tint))
        tree.links.new(base, principled.inputs['Base Color'])
        principled.inputs['Roughness'].default_value = rough
        principled.inputs['IOR'].default_value = 1.49
        principled.inputs['Transmission Weight'].default_value = transmission
        emission = scalar(tree, line, 'MULTIPLY', .14)
        tree.links.new(emission, principled.inputs['Emission Strength'])
        principled.inputs['Emission Color'].default_value = (.35, .66, .92, 1)
        coverage = scalar(tree, scalar(tree, wet, 'MULTIPLY', wet_coverage - dry_coverage), 'ADD', dry_coverage)
        tree.links.new(coverage, principled.inputs['Alpha'])
    return len(data['sheets'])


def point_rays(scene, west, camera):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    wall_parts = []
    for obj in scene.objects:
        if obj.type == 'MESH' and (obj.name.startswith('West • enclosed folded') or obj.name.startswith('Fitted section')):
            wall_parts.append((BVHTree.FromObject(obj, depsgraph), obj.matrix_world.inverted()))
    assert len(wall_parts) >= 2
    result = []
    for source in west:
        target = source.matrix_world.translation
        visible = 0
        samples = 0
        for eye in (1.15, 1.25, 1.40, 1.55, 1.60, 1.62, 1.68, 1.70):
            for x, y in ((camera.location.x, camera.location.y), (3.05, 2.80), (2.40, 4.25), (3.55, 3.75)):
                origin = Vector((x, y, eye))
                blocked = False
                for bvh, world_to_local in wall_parts:
                    start = world_to_local @ origin
                    end = world_to_local @ target
                    ray = end - start
                    if bvh.ray_cast(start, ray.normalized(), max(0, ray.length - .001))[0] is not None:
                        blocked = True
                        break
                visible += not blocked
                samples += 1
        result.append({'source': source.name, 'sampleCount': samples, 'directEmitterCentreRays': visible})
    return result


def neutral_key(scene, camera):
    world = bpy.data.worlds.new('QA neutral diagnostic world')
    world.use_nodes = True
    backdrop = world.node_tree.nodes.get('Background')
    backdrop.inputs['Color'].default_value = (.16, .16, .16, 1)
    backdrop.inputs['Strength'].default_value = .6
    scene.world = world
    target = Vector((.70, 3.35, 1.42))
    for index, offset, watts, size in ((1, (.33, -.35, .54), 155, 1.5), (2, (-.12, .38, 1.05), 38, 1.95)):
        light = bpy.data.lights.new(f'QA neutral wash {index}', 'AREA')
        light.energy = watts
        light.size = size
        obj = bpy.data.objects.new(light.name, light)
        scene.collection.objects.link(obj)
        obj.location = camera.location + Vector(offset)
        obj.rotation_euler = (target - obj.location).to_track_quat('-Z', 'Y').to_euler()


def photos(args):
    scene = bpy.context.scene
    scene.frame_set(3811)
    source = Path(bpy.data.filepath)
    source_hash = digest(source)
    assert source_hash == '5d4d880e340739859c784fbbab35cf8795f575b5825aa8bc9fab3add76ee585f', source_hash
    assert scene.render.fps == 30 and scene.render.fps_base == 1
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = args.samples
    scene.cycles.seed = 57
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 5
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 2
    scene.render.resolution_x = args.width
    scene.render.resolution_y = int(args.width * .625)
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 92
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.exposure = .14
    scene.view_settings.gamma = 1
    scene.view_settings.look = 'None'
    args.output.mkdir(parents=True, exist_ok=True)
    data = json.loads(args.perspex.read_text(encoding='utf-8'))
    sheets = add_perspex(scene, data)
    assert sheets == 12
    camera = scene.objects['Sea wall • West fissure oblique']
    visitor = scene.objects['Sea wall • West visitor']
    light_objects = [obj for obj in scene.objects if obj.type == 'LIGHT']
    original_visibility = {obj.name: obj.hide_render for obj in light_objects}
    west = sorted((o for o in light_objects if re.search(r'West concealed (0[1-9]|1[0-3])$', o.name)), key=lambda o: o.name)
    main = sorted((o for o in light_objects if re.match(r'^LX0[1-8]\b', o.name)), key=lambda o: o.name)
    assert len(west) == 13 and len(main) == 8
    bpy.context.view_layer.update()
    main_snapshot = snapshot(main)
    central_snapshot = snapshot(west)
    rays = point_rays(scene, west, camera)
    receipt = {'sourceFile': source.name, 'sourceSha256': source_hash, 'frame': scene.frame_current, 'fps': 30,
               'second': 127, 'blender': bpy.app.version_string, 'engine': 'Cycles CPU', 'threads': 2,
               'samples': args.samples, 'samplingSeed': 57, 'exposureEV': .14, 'viewTransform': 'AgX',
               'resolution': [scene.render.resolution_x, scene.render.resolution_y],
               'perspexWallSourceSHA256': data['wallSourceSHA256'], 'perspexSheetCount': sheets,
               'perspexOptics': 'Blender Principled study materials with exact current sheet geometry and sampled WebGL waterline; optical appearance is a renderer translation.',
               'waterlineM': data['water']['nominalWaterlineM'], 'westEmittersScored': central_snapshot, 'mainFixtures': main_snapshot,
               'digitalCentreRayAudit': rays, 'images': {}}

    def render(name, view):
        scene.camera = view
        bpy.context.view_layer.update()
        assert snapshot(main) == main_snapshot, 'Main fixture transform or native aim changed'
        path = args.output / f'{name}.jpg'
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        receipt['images'][name] = {'file': path.name, 'sha256': digest(path), 'camera': view.name,
                                   'matrix': [list(row) for row in view.matrix_world], 'lensMm': view.data.lens}
        (args.output / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n', encoding='utf-8')

    render('west-3811-on', camera)
    material = bpy.data.materials['Sea wall • West frost and blind blue throat']
    tree = material.node_tree
    emission = tree.nodes.get('Principled BSDF').inputs['Emission Strength']
    prior = emission.default_value
    linked_sockets = [link.from_socket for link in emission.links]
    west_visibility = [obj.hide_render for obj in west]
    for obj in west:
        obj.hide_render = True
    for link in list(emission.links):
        tree.links.remove(link)
    emission.default_value = 0
    render('west-3811-off', camera)
    for obj in light_objects:
        obj.hide_render = True
    original_world = scene.world
    neutral_key(scene, camera)
    render('west-3811-neutral', camera)
    for obj in scene.objects:
        if obj.type == 'LIGHT' and obj not in light_objects:
            obj.hide_render = True
    scene.world = original_world
    for obj, hidden in zip(west, west_visibility):
        obj.hide_render = hidden
    for obj in light_objects:
        if obj not in west:
            obj.hide_render = original_visibility[obj.name]
    for link in linked_sockets:
        tree.links.new(link, emission)
    emission.default_value = prior
    render('west-3811-visitor-oblique', visitor)
    assert digest(source) == source_hash


parser = argparse.ArgumentParser()
parser.add_argument('--perspex', type=Path, required=True)
parser.add_argument('--output', type=Path, required=True)
parser.add_argument('--width', type=int, default=704)
parser.add_argument('--samples', type=int, default=10)
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
photos(args)
