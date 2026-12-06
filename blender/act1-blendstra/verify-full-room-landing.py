"""Verify packed GLB tracks against every browser sample used to build them."""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

import importlib.util


spec = importlib.util.spec_from_file_location("landing_packer", Path(__file__).with_name("pack-full-room-landing.py"))
packer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(packer)


def interpolate(doc, binary, channel, clip, clock):
    sampler = clip["samplers"][channel["sampler"]]

    def read(index, columns):
        accessor = doc["accessors"][index]
        view = doc["bufferViews"][accessor["bufferView"]]
        assert accessor["componentType"] == 5126 and "byteStride" not in view
        return np.frombuffer(binary, "<f4", accessor["count"] * columns,
                             view.get("byteOffset", 0) + accessor.get("byteOffset", 0)).reshape(-1, columns)

    times = read(sampler["input"], 1).ravel()
    values = read(sampler["output"], 4 if channel["target"]["path"] == "rotation" else 3)
    assert len(times) == len(values) and np.all(np.diff(times) > 0)
    if sampler.get("interpolation", "LINEAR") == "STEP":
        return values[np.maximum(0, np.searchsorted(times, clock, side="right") - 1)]
    result = np.column_stack([np.interp(clock, times, values[:, i]) for i in range(values.shape[1])])
    if channel["target"]["path"] == "rotation":
        result /= np.linalg.norm(result, axis=1, keepdims=True)
    return result


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("samples", type=Path)
    cli.add_argument("assets", type=Path, nargs="+")
    args = cli.parse_args()
    payload = json.loads(args.samples.read_text())
    receipt = {}
    for path in args.assets:
        doc, binary = packer.glb(path)
        assert doc["asset"]["extras"]["runtimeSources"] == payload["sources"]
        clock = np.arange(payload["duration"] * payload["fps"] + 1, dtype=np.float32) / payload["fps"]
        indexed = {node["name"]: i for i, node in enumerate(doc["nodes"])}
        node = indexed["Relief vessel aperture"]
        board = indexed["Landing board · captive bow hinge"]
        shoes = indexed["Landing board · fixed bow hinge shoes"]
        floor = indexed["Fitted floor • flush lead etching"]
        assert floor in doc["scenes"][0]["nodes"] and node in doc["scenes"][0]["nodes"]
        assert [doc["nodes"][i]["name"] for i in doc["nodes"][node]["children"]] == payload["nativeNames"]
        assert len([n for n in doc["nodes"] if (n.get("extras") or {}).get("ANT-021 address")]) == 800
        assert len(doc["animations"]) == 8
        basin = doc["nodes"][indexed["Act1_Water_Basin"]]
        assert basin["extras"]["landingPocket"] == payload["pocket"]
        primitive = doc["meshes"][basin["mesh"]]["primitives"][0]
        assert "indices" not in primitive
        floor_y = doc["accessors"][primitive["attributes"]["POSITION"]]["min"][1]
        np.testing.assert_allclose(floor_y, payload["pocket"]["outerBottomY"], atol=5e-7)
        for part in payload["pocketParts"]:
            node_part = doc["nodes"][indexed[part["name"]]]
            primitive_part = doc["meshes"][node_part["mesh"]]["primitives"][0]
            for key, expectation in part["attributes"].items():
                access = doc["accessors"][primitive_part["attributes"][key]]
                view = doc["bufferViews"][access["bufferView"]]
                decoded = np.frombuffer(binary, "<f4", access["count"] * expectation["width"], view["byteOffset"])
                np.testing.assert_array_equal(decoded, np.asarray(expectation["values"], dtype="<f4"))
        bay_receipts = {}
        for clip, sampled in zip(doc["animations"], payload["clips"]):
            assert clip["name"] == sampled["name"]
            indexed_channels = {(c["target"]["node"], c["target"]["path"]): c for c in clip["channels"]}
            assert len(indexed_channels) == len(clip["channels"])
            tracks = sampled["tracks"]

            def check(i, kind, expected):
                reconstructed = interpolate(doc, binary, indexed_channels[i, kind], clip, clock)
                return np.testing.assert_allclose(reconstructed, np.asarray(expected), rtol=0, atol=5e-7)

            check(node, "translation", tracks["position"])
            check(node, "rotation", tracks["rotation"])
            check(node, "scale", tracks["scale"])
            check(board, "translation", tracks["boardPosition"])
            check(board, "rotation", tracks["boardRotation"])
            check(board, "scale", [[int(value)] * 3 for value in tracks["boardVisible"]])
            check(shoes, "translation", tracks["mountPosition"])
            check(shoes, "scale", [[int(value)] * 3 for value in tracks["mountVisible"]])
            for address, motion in zip(sampled["ids"], np.asarray(tracks["offsets"]).T):
                i = indexed[address]
                origin = doc["nodes"][i]["translation"]
                expected = np.tile(origin, (len(motion), 1))
                expected[:, 1] += motion
                check(i, "translation", expected)
                assert motion[0] == motion[-1] == 0 and np.min(motion) < 0
            for name, values in zip(payload["floats"], np.asarray(tracks["brash"]).transpose(1, 0, 2)):
                if np.any(values != values[0]):
                    check(indexed[name], "translation", values)
            bay_receipts[sampled["bay"]] = {
                "durationSeconds": payload["duration"],
                "framesVerified": len(clock),
                "independentMovingAddresses": len(sampled["ids"]),
                "tenderApproachM": float(tracks["position"][0][2] - min(row[2] for row in tracks["position"])),
                "maxPocketDropM": -float(np.min(tracks["offsets"])),
                "boardShownFrames": sum(tracks["boardVisible"]),
            }
        receipt[path.name] = {"sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                              "bytes": path.stat().st_size, "bays": bay_receipts}
    print(json.dumps({"sources": payload["sources"], "receivingPocket": payload["pocket"],
                      "remeshedParts": [part["name"] for part in payload["pocketParts"]],
                      "assets": receipt}, indent=2))


if __name__ == "__main__":
    main()
