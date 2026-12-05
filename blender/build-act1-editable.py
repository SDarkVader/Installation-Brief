"""Build the separate Act 1 scene with Blender running in background mode.

Native build:
  blender -b ORIGINAL.blend --disable-autoexec --python-exit-code 1 -P build-act1-editable.py -- INPUT_DIR OUTPUT.blend

GLB-based inspection build (an exact source geometry export, using Blender's glTF import):
  blender -b --factory-startup --python-exit-code 1 -P build-act1-editable.py -- INPUT_DIR OUTPUT.blend --glb
"""
import argparse
import hashlib
import json
from math import isclose
from pathlib import Path
import re
import sys

import bpy
import numpy as np


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def keyframes(curve, frames, values):
    # Keep both ends of each flat run. Linear interpolation then matches every
    # sampled integer frame without duplicating thousands of idle keys.
    mask = np.ones(values.size, dtype=bool)
    mask[1:-1] = (values[1:-1] != values[:-2]) | (values[1:-1] != values[2:])
    selected = np.column_stack((frames[mask], values[mask])).astype(np.float32)
    points = curve.keyframe_points
    points.add(len(selected))
    points.foreach_set("co", selected.ravel())
    linear = bpy.types.Keyframe.bl_rna.properties["interpolation"].enum_items["LINEAR"].value
    points.foreach_set("interpolation", np.full(len(selected), linear, dtype=np.int32))
    curve.update()
    return len(selected)


def curves_for(obj):
    action = bpy.data.actions.new(f"Act 1 · {obj.name} · 30 fps")
    animation = obj.animation_data_create()
    animation.action = action
    if hasattr(action, "slots"):
        slot = action.slots.new("OBJECT", obj.name)
        animation.action_slot = slot
        strip = action.layers.new("Act 1").strips.new(type="KEYFRAME")
        return strip.channelbag(slot, ensure=True).fcurves
    return action.fcurves


def ice_material(cliff):
    source = cliff.active_material
    if source is None or not source.use_nodes:
        material = bpy.data.materials.new("Act 1 ice")
        material.use_nodes = True
    else:
        material = source.copy()
        material.name = "Act 1 ice · source finish and cue RGB"
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    surface = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
    vertex_color = nodes.new("ShaderNodeVertexColor")
    vertex_color.layer_name = "Runtime ice tint"
    vertex_color.location = (surface.location.x - 420, surface.location.y - 230)
    multiply = nodes.new("ShaderNodeMixRGB")
    multiply.blend_type = "MULTIPLY"
    multiply.inputs[0].default_value = 1.0
    multiply.location = (surface.location.x - 210, surface.location.y - 100)
    base = surface.inputs["Base Color"]
    if base.is_linked:
        links.new(base.links[0].from_socket, multiply.inputs[1])
    else:
        multiply.inputs[1].default_value = base.default_value
    links.new(vertex_color.outputs["Color"], multiply.inputs[2])
    links.new(multiply.outputs["Color"], base)

    cue = nodes.new("ShaderNodeObjectInfo")
    cue.location = (surface.location.x - 210, surface.location.y - 380)
    links.new(cue.outputs["Color"], surface.inputs["Emission Color"])
    links.new(cue.outputs["Alpha"], surface.inputs["Emission Strength"])
    return material


def new_piece(cell, data, material, collection):
    label = cell["id"]
    origin = np.array(cell["origin"], dtype=np.float32)
    positions, indices = np.unique(data[:, :3], axis=0, return_inverse=True)
    triangles = indices.reshape((-1, 3))
    mesh = bpy.data.meshes.new(f"{label} · production triangles")
    mesh.from_pydata((positions - origin).tolist(), [], triangles.tolist())
    mesh.update()
    assert len(mesh.polygons) * 3 == len(mesh.loops) == len(data), label
    mesh.polygons.foreach_set("use_smooth", np.ones(len(triangles), dtype=bool))
    mesh.normals_split_custom_set(data[:, 3:6].tolist())
    uv = mesh.uv_layers.new(name="UVMap")
    uv.data.foreach_set("uv", np.ascontiguousarray(data[:, 6:8]).ravel())
    tint = mesh.color_attributes.new(name="Runtime ice tint", type="FLOAT_COLOR", domain="CORNER")
    rgba = np.ones((len(data), 4), dtype=np.float32)
    rgba[:, :3] = data[:, 8:11]
    tint.data.foreach_set("color", rgba.ravel())
    mesh.materials.append(material)

    obj = bpy.data.objects.new(label, mesh)
    collection.objects.link(obj)
    obj.location = origin.tolist()
    obj.color = (0, 0, 0, 0)
    obj["act1_cell_id"] = label
    obj["act1_bay"] = cell["bay"]
    obj["act1_water_entry_cap"] = cell["cap"]
    obj["rest_z_min_m"] = cell["restBoundsZ"]["low"]
    obj["rest_z_max_m"] = cell["restBoundsZ"]["high"]
    return obj


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--glb", action="store_true", help="Build from the bundled GLB instead of an opened native master.")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    metadata = json.loads((args.data / "act1-ice.json").read_text(encoding="utf-8"))
    assert metadata["schema"] == 1 and metadata["cellCount"] == 800
    output = args.output.resolve()
    assert output.suffix == ".blend" and output.name != "ANT-021_R0.8_AGY_Review_v01.blend"
    native_path = Path(bpy.data.filepath).resolve() if bpy.data.filepath else None
    assert output != native_path
    scene = bpy.context.scene

    if args.glb:
        assert native_path is None, "Run the GLB build with --factory-startup and no input .blend."
        glb = args.data / "ant021-source.glb"
        assert digest(glb) == metadata["sourceGlbSha256"]
        for existing in list(scene.objects):
            bpy.data.objects.remove(existing, do_unlink=True)
        bpy.ops.import_scene.gltf(filepath=str(glb))
    else:
        assert native_path is not None and digest(native_path) == metadata["sourceNativeSha256"], "Open the matching native master."
        prior_absolute = {}
        for image in bpy.data.images:
            if image.filepath.startswith("//") and image.packed_file is None:
                prior_absolute[image.name] = bpy.path.abspath(image.filepath)
        # save_as_mainfile relative_remap keeps absolute media resolution if the
        # new candidate sits in a different directory from its original source.
    assert bpy.data.objects.get("Panorama_Picture") is not None
    cliff = bpy.data.objects.get("Act1_Stationary_Ice_Cliff")
    assert cliff is not None and cliff.type == "MESH"
    assert all(bpy.data.objects.get(cell["id"]) is None for cell in metadata["cells"])

    old_object_count = len(scene.objects)
    legacy = re.compile(r"^E_Frag_0[1-4](?:_|$)|^Act1_E_Water_Ripple_|^Act1_Caption_|^Act1_E_Backdrop_Response$")
    for existing in scene.objects:
        if existing == cliff or legacy.search(existing.name):
            existing.hide_render = True
            existing.hide_viewport = True
    material = ice_material(cliff)
    collection = bpy.data.collections.new("ACT 1 · editable ice · 800 runtime cells")
    scene.collection.children.link(collection)
    bays = {bay: bpy.data.collections.new(f"ACT 1 · Bay {bay} · 100 cells") for bay in "ABCDEFGH"}
    for group in bays.values():
        collection.children.link(group)

    samples = metadata["samples"]
    first_frame = metadata["blenderFirstFrame"]
    frames = np.arange(first_frame, first_frame + samples)
    motion = np.fromfile(args.data / "act1-ice-motion.f32", dtype="<f4").reshape(samples, metadata["cellCount"])
    geometry = np.fromfile(args.data / "act1-ice-mesh.f32", dtype="<f4").reshape(metadata["vertexCursor"], 11)
    cap_rgbw = np.fromfile(args.data / "act1-ice-caps.f32", dtype="<f4").reshape(samples, len(metadata["releases"]), 4)
    caps = {release["id"]: index for index, release in enumerate(metadata["releases"])}
    assert np.all(motion[0] == 0) and np.all(motion[-1] == 0)

    objects = []
    key_count = 0
    for index, cell in enumerate(metadata["cells"]):
        begin = cell["startsAt"]
        obj = new_piece(cell, geometry[begin:begin + cell["count"]], material, bays[cell["bay"]])
        objects.append(obj)
        curves = curves_for(obj)
        key_count += keyframes(curves.new("location", index=2), frames, motion[:, index])
        cap_index = caps.get(cell["id"])
        if cap_index is not None:
            for channel in range(4):
                key_count += keyframes(curves.new("color", index=channel), frames, cap_rgbw[:, cap_index, channel])

    scene.render.fps = metadata["fps"]
    scene.render.fps_base = 1.0
    scene.frame_start, scene.frame_end = int(frames[0]), int(frames[-1])
    scene.timeline_markers.new("ACT 1 · start", frame=scene.frame_start)
    scene.timeline_markers.new("ACT 1 · 03:04", frame=scene.frame_end)
    proof_samples = {0, samples - 1, int(np.argmax(np.count_nonzero(motion, axis=1)))}
    for release in metadata["releases"]:
        label = release["id"]
        start = round(release["second"] * scene.render.fps)
        contact = round(release["contactSecond"] * scene.render.fps)
        bottom = start + scene.render.fps
        scene.timeline_markers.new(f"{label} · release", frame=start + first_frame)
        scene.timeline_markers.new(f"{label} · water contact", frame=contact + first_frame)
        proof_samples.update((start, contact, bottom))

    for sample in sorted(proof_samples):
        scene.frame_set(first_frame + sample)
        assert all(isclose(obj.location.z, motion[sample, index], abs_tol=2e-7) for index, obj in enumerate(objects)), sample
        for label, index in caps.items():
            assert np.allclose(bpy.data.objects[label].color, cap_rgbw[sample, index], atol=2e-7), (sample, label)
    assert len(scene.objects) == old_object_count + 800
    assert [len(bay.objects) for bay in bays.values()] == [100] * 8

    scene["act1_build_source"] = "reviewed native Blender master" if not args.glb else "exact reviewed GLB"
    scene["act1_native_master_sha256"] = metadata["sourceNativeSha256"]
    scene["act1_runtime_sources"] = json.dumps(metadata["runtimeSha256"], sort_keys=True)
    scene["act1_world_vertical"] = "Blender Z / Three Y / metres"
    scene["act1_fixed_water_datum_m"] = metadata["waterDatumM"]
    scene["act1_runtime_cells"] = len(objects)
    scene["act1_scope"] = "Native room context and editable ice motion/cap RGB, 0–184 s. Water shaders, speakers and browser controls remain in the room application."
    scene.frame_set(scene.frame_start)
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True, relative_remap=True)
    if not args.glb:
        for name, absolute in prior_absolute.items():
            assert bpy.path.abspath(bpy.data.images[name].filepath) == absolute
        assert digest(native_path) == metadata["sourceNativeSha256"]
    print("ACT1_RESULT " + json.dumps({"path": str(output), "blender": bpy.app.version_string,
        "source": scene["act1_build_source"], "objects": len(scene.objects), "iceMeshes": len(objects),
        "triangles": sum(len(obj.data.polygons) for obj in objects), "frameRange": [scene.frame_start, scene.frame_end],
        "fps": scene.render.fps, "fcurveKeys": key_count, "proofSamples": len(proof_samples), "bytes": output.stat().st_size}))


if __name__ == "__main__":
    main()
