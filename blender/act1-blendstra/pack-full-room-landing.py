"""Pack sampled browser tracks into the original fitted room and its orbit derivative."""

import argparse
import hashlib
from io import BytesIO
import json
from pathlib import Path
import re
import struct

import numpy as np
from PIL import Image


def glb(path):
    data = path.read_bytes()
    magic, version, size, count, kind = struct.unpack_from("<5I", data)
    assert (magic, version, size, kind) == (0x46546C67, 2, len(data), 0x4E4F534A)
    return json.loads(data[20:20 + count]), bytearray(data[28 + count:])


def packed(values, indices):
    order = sorted(indices)
    return [values[i] for i in order], {index: i for i, index in enumerate(order)}


def compact(doc, binary):
    pending = [i for scene in doc["scenes"] for i in scene["nodes"]]
    live = set()
    while pending:
        index = pending.pop()
        if index not in live:
            live.add(index)
            pending.extend(doc["nodes"][index].get("children", []))
    doc["nodes"], addresses = packed(doc["nodes"], live)
    for scene in doc["scenes"]:
        scene["nodes"] = [addresses[i] for i in scene["nodes"]]
    for node in doc["nodes"]:
        if "children" in node:
            node["children"] = [addresses[i] for i in node["children"]]
    meshes, mesh_map = packed(doc["meshes"], {n["mesh"] for n in doc["nodes"] if "mesh" in n})
    doc["meshes"] = meshes
    for node in doc["nodes"]:
        if "mesh" in node:
            node["mesh"] = mesh_map[node["mesh"]]
    prims = [primitive for mesh in meshes for primitive in mesh["primitives"]]
    used = set()
    for p in prims:
        used.update(p["attributes"].values())
        used.update(p[k] for k in ("indices",) if k in p)
        assert "targets" not in p
    samplers = [s for a in doc["animations"] for s in a["samplers"]]
    for s in samplers:
        used.update((s["input"], s["output"]))
    for animation in doc["animations"]:
        for channel in animation["channels"]:
            target = channel["target"]
            target["node"] = addresses[target["node"]]
    doc["accessors"], attrs = packed(doc["accessors"], used)
    for p in prims:
        p["attributes"] = {key: attrs[i] for key, i in p["attributes"].items()}
        if "indices" in p:
            p["indices"] = attrs[p["indices"]]
    for s in samplers:
        for key in ("input", "output"):
            s[key] = attrs[s[key]]
    view_users = doc["accessors"] + doc["images"]
    assert all("sparse" not in a for a in view_users)
    doc["bufferViews"], views = packed(doc["bufferViews"], {a["bufferView"] for a in view_users})
    for user in view_users:
        user["bufferView"] = views[user["bufferView"]]
    out = bytearray()
    for view in doc["bufferViews"]:
        start = view.get("byteOffset", 0)
        out.extend(b"\0" * (-len(out) % 4))
        view["byteOffset"] = len(out)
        out.extend(binary[start:start + view["byteLength"]])
    return out


def append_view(doc, binary, block, target=None):
    binary.extend(b"\0" * (-len(binary) % 4))
    view = {"buffer": 0, "byteOffset": len(binary), "byteLength": len(block)}
    if target:
        view["target"] = target
    binary.extend(block)
    doc["bufferViews"].append(view)
    return len(doc["bufferViews"]) - 1


def accessor(doc, binary, data, kind, component=5126, target=None, bounded=False, normalized=False):
    values = np.ascontiguousarray(data, dtype={5126: "<f4", 5125: "<u4", 5123: "<u2"}[component])
    i = append_view(doc, binary, values.tobytes(), target)
    entry = {"bufferView": i, "componentType": component, "count": len(values), "type": kind}
    if normalized:
        entry["normalized"] = True
    if bounded:
        columns = values.reshape(len(values), -1)
        entry.update(min=columns.min(axis=0).tolist(), max=columns.max(axis=0).tolist())
    doc["accessors"].append(entry)
    return len(doc["accessors"]) - 1


def frame_indices(values, step):
    adjacent_moves = np.any(values[1:] != values[:-1], axis=1)
    if step:
        return np.flatnonzero(np.r_[True, adjacent_moves])
    return np.flatnonzero(np.r_[True, adjacent_moves] | np.r_[adjacent_moves, True])


def track(doc, binary, clip, cache, fps, target, kind, values, step=False):
    columns = 4 if kind == "rotation" else 3
    values = np.asarray(values, dtype="<f4").reshape(-1, columns)
    rows = frame_indices(values, step)
    times = tuple(rows)
    if times not in cache:
        cache[times] = accessor(doc, binary, rows / fps, "SCALAR", bounded=True)
    at = cache[times]
    result = accessor(doc, binary, values[rows], f"VEC{columns}")
    clip["channels"].append({"sampler": len(clip["samplers"]), "target": {"node": target, "path": kind}})
    clip["samplers"].append({"input": at, "output": result, "interpolation": "STEP" if step else "LINEAR"})


def make_part(doc, binary, part):
    p = accessor(doc, binary, np.asarray(part["vertices"]).reshape(-1, 3), "VEC3", target=34962, bounded=True)
    n = accessor(doc, binary, np.asarray(part["normals"]).reshape(-1, 3), "VEC3", target=34962)
    f = accessor(doc, binary, part["indices"], "SCALAR", 5123, 34963)
    finish = part["finish"]
    index = len(doc["materials"])
    doc["materials"].append({"name": part["name"], "pbrMetallicRoughness": {
        "baseColorFactor": [*finish["colour"], 1],
        "roughnessFactor": finish["roughness"], "metallicFactor": finish["metalness"],
    }})
    mesh = len(doc["meshes"])
    doc["meshes"].append({"name": part["name"], "primitives": [{"attributes": {"POSITION": p, "NORMAL": n},
                                                                "indices": f, "material": index}]})
    node_index = len(doc["nodes"])
    doc["nodes"].append({"mesh": mesh, "name": part["name"], "translation": part["position"],
                         "rotation": part["rotation"], "scale": part["scale"]})
    return node_index


def preview_images(doc, binary):
    for image in doc["images"]:
        view = doc["bufferViews"][image["bufferView"]]
        start = view.get("byteOffset", 0)
        original = BytesIO(binary[start:start + view["byteLength"]])
        resized = Image.open(original)
        high = any(word in image.get("name", "").lower() for word in ("blueice-base", "fixed scenic"))
        limit = 256 if high else 128
        resized.thumbnail((limit, limit), Image.Resampling.LANCZOS)
        png = BytesIO()
        resized.save(png, format="PNG", optimize=True)
        image.update(bufferView=append_view(doc, binary, png.getvalue()), mimeType="image/png")


def optimize_wall_panels(doc, binary):
    def data(index):
        access = doc["accessors"][index]
        view = doc["bufferViews"][access["bufferView"]]
        begin = view.get("byteOffset", 0) + access.get("byteOffset", 0)
        count = access["count"]
        columns = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[access["type"]]
        dtype = np.dtype({5126: "<f4", 5125: "<u4", 5123: "<u2"}[access["componentType"]])
        assert "byteStride" not in view
        raw = bytes(binary[begin:begin + count * columns * dtype.itemsize])
        return np.frombuffer(raw, dtype=dtype).reshape(count, columns)

    for node in doc["nodes"]:
        if "enclosed folded mountain cassettes" not in node["name"]:
            continue
        for primitive in doc["meshes"][node["mesh"]]["primitives"]:
            attrs = primitive["attributes"]
            assert sorted(attrs) == ["NORMAL", "POSITION", "TEXCOORD_0"]
            joined = np.column_stack([data(attrs[key]) for key in ("POSITION", "NORMAL", "TEXCOORD_0")])
            indices = data(primitive["indices"]).ravel()
            packed_vertices, inverse = np.unique(joined, axis=0, return_inverse=True)
            assert np.array_equal(joined[indices], packed_vertices[inverse[indices]])
            uv = packed_vertices[:, 6:]
            assert np.all(uv >= 0) and np.all(uv <= 1)
            quantized = np.rint(uv * 65535)
            attrs["POSITION"] = accessor(doc, binary, packed_vertices[:, :3], "VEC3", target=34962, bounded=True)
            attrs["NORMAL"] = accessor(doc, binary, packed_vertices[:, 3:6], "VEC3", target=34962)
            attrs["TEXCOORD_0"] = accessor(doc, binary, quantized, "VEC2", 5123, 34962, normalized=True)
            component = 5123 if len(packed_vertices) <= 65535 else 5125
            primitive["indices"] = accessor(doc, binary, inverse[indices], "SCALAR", component, 34963)


def place_camera(doc, name, eye, center, yfov):
    forward = np.asarray(eye, float) - np.asarray(center, float)
    forward /= np.linalg.norm(forward)
    right = np.cross([0, 1, 0], forward)
    right /= np.linalg.norm(right)
    up = np.cross(forward, right)
    mat = [*right, 0, *up, 0, *forward, 0, *eye, 1]
    cameras = doc.setdefault("cameras", [])
    node = len(doc["nodes"])
    doc["nodes"].append({"name": name, "matrix": mat, "camera": len(cameras)})
    cameras.append({"name": name, "type": "perspective", "perspective": {"yfov": yfov, "znear": .02, "zfar": 40}})
    doc["scenes"][0]["nodes"].append(node)


def write_glb(path, doc, binary):
    binary.extend(b"\0" * (-len(binary) % 4))
    doc["buffers"][0]["byteLength"] = len(binary)
    packed_json = json.dumps(doc, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    packed_json += b" " * (-len(packed_json) % 4)
    total = 28 + len(binary) + len(packed_json)
    with path.open("wb") as output:
        output.write(struct.pack("<5I", 0x46546C67, 2, total, len(packed_json), 0x4E4F534A))
        output.write(packed_json)
        output.write(struct.pack("<2I", len(binary), 0x004E4942))
        output.write(binary)


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("source", type=Path, help="original fitted-room GLB")
    cli.add_argument("geometry", type=Path, help="existing act1-articulation.glb with 800 selectable address meshes")
    cli.add_argument("samples", type=Path, help="runtime capture from sample-full-room-landing.mjs")
    cli.add_argument("output", type=Path)
    cli.add_argument("--cutaway", action="store_true")
    args = cli.parse_args()
    sampled = json.loads(args.samples.read_text())
    source, _ = glb(args.source)
    doc, binary = glb(args.geometry)
    original_sha = hashlib.sha256(args.source.read_bytes()).hexdigest()
    assert doc["asset"]["extras"]["glbSourceSha256"] == original_sha
    index = {n["name"]: i for i, n in enumerate(doc["nodes"])}
    assert len(source["nodes"]) == 317
    assert all(n["name"] == doc["nodes"][i]["name"] for i, n in enumerate(source["nodes"]))
    assert len([n for n in doc["nodes"] if re.fullmatch("[A-H]-[0-9]{2}-[0-9]{2}", n["name"])]) == 800
    native = index["Relief vessel aperture"]
    assert [doc["nodes"][i]["name"] for i in doc["nodes"][native]["children"]] == sampled["nativeNames"]
    ice_root = index["ANT-021 · 800 editable addresses A–H"]
    stale = re.compile(r"^(E_Frag_0[1-4](?:_|$)|Act1_E_Water_Ripple_|Act1_Caption_|Act1_E_Backdrop_Response$|Act1_Stationary_Ice_Cliff$)")
    hidden = {"Continuous ceiling • visitor view", "Fitted section • oblique glacial cuts in mineral till",
              "Cornice • pale fascia", "Cornice • shadow cove underside", "Cornice • tucked warm source"}
    retired = set(hidden if args.cutaway else ())
    retired.update(n["name"] for n in source["nodes"] if stale.search(n["name"]))
    for i, node in enumerate(source["nodes"]):
        if "children" in node:
            children = [k for k in node["children"] if source["nodes"][k]["name"] not in retired]
            if children:
                doc["nodes"][i]["children"] = children
            else:
                doc["nodes"][i].pop("children", None)
    roots = [i for i in source["scenes"][0]["nodes"] if source["nodes"][i]["name"] not in retired]
    doc["scenes"][0]["nodes"] = [*roots, ice_root]
    for part in sampled["pocketParts"]:
        part_node = doc["nodes"][index[part["name"]]]
        primitive = doc["meshes"][part_node["mesh"]]["primitives"][0]
        primitive.pop("indices", None)
        if part["indices"] is not None:
            component = 5123 if max(part["indices"]) < 65535 else 5125
            primitive["indices"] = accessor(doc, binary, part["indices"], "SCALAR", component, 34963)
        primitive["attributes"] = {
            key: accessor(doc, binary, np.asarray(attribute["values"]).reshape(-1, attribute["width"]),
                          f'VEC{attribute["width"]}', target=34962, bounded=(key == "POSITION"))
            for key, attribute in part["attributes"].items()
        }
    basin_node = doc["nodes"][index["Act1_Water_Basin"]]
    basin_node.setdefault("extras", {})["landingPocket"] = sampled["pocket"]
    if args.cutaway:
        preview_images(doc, binary)
        optimize_wall_panels(doc, binary)
    hinge = len(doc["nodes"])
    deck = hinge + 1
    doc["nodes"].extend([{"name": "Landing board · captive bow hinge", "scale": [0, 0, 0]},
                         {"name": "Landing board · deck and runners", "translation": sampled["bedPosition"]}])
    pins = [make_part(doc, binary, part) for part in sampled["pins"]]
    doc["nodes"][hinge]["children"] = [deck, *pins]
    doc["nodes"][deck]["children"] = [make_part(doc, binary, part) for part in sampled["boardParts"]]
    doc["scenes"][0]["nodes"].append(hinge)
    shoes = len(doc["nodes"])
    doc["nodes"].append({"name": "Landing board · fixed bow hinge shoes", "scale": [0, 0, 0]})
    shoe_meshes = [make_part(doc, binary, part) for part in sampled["shoes"]]
    doc["nodes"][shoes]["children"] = shoe_meshes
    doc["scenes"][0]["nodes"].append(shoes)
    seat = None
    if sampled.get("seatPart"):
        seat = make_part(doc, binary, sampled["seatPart"])
        doc["nodes"][seat]["scale"] = [0, 0, 0]
        doc["scenes"][0]["nodes"].append(seat)

    # At the resting scene presentation the one tender is out in the basin of Bay F.
    initial = sampled["clips"][5]["tracks"]
    doc["nodes"][native].update(translation=initial["position"][0], rotation=initial["rotation"][0], scale=initial["scale"][0])
    doc["animations"] = []
    time_cache = {}
    for match in sampled["clips"]:
        bay = match["bay"]
        animation = {"name": match["name"], "channels": [], "samplers": [],
                     "extras": {"bay": bay, "durationSeconds": sampled["duration"], "sampleFps": sampled["fps"]}}
        doc["animations"].append(animation)
        t = match["tracks"]

        def bind(node, attribute, values, step=False):
            track(doc, binary, animation, time_cache, sampled["fps"], node, attribute, values, step)

        bind(native, "translation", t["position"])
        bind(native, "rotation", t["rotation"])
        bind(native, "scale", t["scale"], step=True)
        bind(hinge, "translation", t["boardPosition"])
        bind(hinge, "rotation", t["boardRotation"])
        bind(hinge, "scale", [[int(visible)] * 3 for visible in t["boardVisible"]], step=True)
        bind(deck, "scale", [match["boardScale"]])
        bind(shoes, "translation", t["mountPosition"])
        bind(shoes, "scale", [[int(visible)] * 3 for visible in t["mountVisible"]], step=True)
        for node, position in zip(shoe_meshes, match["shoeTranslations"]):
            bind(node, "translation", [position])
        if seat is not None:
            scale = sampled["seatPart"]["scale"]
            bind(seat, "scale", [scale if active else [0, 0, 0] for active in t["seatVisible"]], step=True)
        for name, values in zip(sampled["floats"], np.asarray(t["brash"]).transpose(1, 0, 2)):
            if np.any(values != values[0]):
                bind(index[name], "translation", values)
        for node, position in zip(pins, match["pinTranslations"]):
            bind(node, "translation", [position])
        # Nonselected addresses have no track and retain the exact static pose.
        for cell, travel in zip(match["ids"], np.asarray(t["offsets"]).T):
            node = index[cell]
            origin = doc["nodes"][node]["translation"]
            path = np.tile(origin, (len(travel), 1))
            path[:, 1] += travel
            bind(node, "translation", path)

    place_camera(doc, "Arrival bay · fitted coast", [5.15, 1.48, -6.2], [4.84, .85, -7.01], .62)
    place_camera(doc, "Room · lifted orbit", [9.1, 7.6, 1.8], [4.1, .6, -4.65], .64)
    doc["asset"]["extras"] = {
        "modelSourceSha256": original_sha,
        "addressGeometrySha256": hashlib.sha256(args.geometry.read_bytes()).hexdigest(),
        "runtimeSources": sampled["sources"],
        "generatedReview": "ANT-021 fitted room · one eight-part tender · 800 selectable addresses",
        "mode": "orbit cutaway" if args.cutaway else "whole fitted room",
        "removedShellParts": sorted(hidden) if args.cutaway else [],
        "previewTextures": "128px, key textures 256px; wall UVs use normalized 16-bit" if args.cutaway else None,
        "runtimeOnly": ["audio", "live water shader", "scenic film"],
    }
    binary = compact(doc, binary)
    write_glb(args.output, doc, binary)
    print(json.dumps({"path": str(args.output), "bytes": args.output.stat().st_size,
                      "sha256": hashlib.sha256(args.output.read_bytes()).hexdigest(),
                      "selectableAddresses": 800, "originalVesselParts": len(sampled["nativeNames"]),
                      "motion": {clip["name"]: len(clip["channels"]) for clip in doc["animations"]}}, indent=2))


if __name__ == "__main__":
    main()
