"""Re-imports every exported .glb, checks it, and writes web/public/models/manifest.json.
Also renders previews/character_with_sword.png (sword.glb parented to SwordSocket) as a socket test.
Run: blender -b -P assets/blender/make_manifest.py
"""
import sys, os, json, struct
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib
import bpy
from mathutils import Vector, Matrix

NOTES = {
    "character.glb": "Root 'Character'. Limbs are separate nodes with origins at joints. Recolour material 'Tint'. SwordSocket (child of ArmR): attach sword.glb with identity transform.",
    "blacksmith.glb": "Root 'Blacksmith'. Same rig as character. 'Hammer' is a child of SwordSocket.",
    "sword.glb": "Node 'Sword', origin at grip centre. Blender local: blade +Y, cutting edge +Z. glTF local: blade along -Z, cutting edge +Y. Add emissive to material 'Blade'.",
    "metin_stone.glb": "Material 'Glow' is emissive (strength 3, KHR_materials_emissive_strength). Nodes Rock / Glow / Rubble.",
    "forge.glb": "Furnace mouth and 'Anvil' face +Z (glTF). Material 'Fire' is emissive. 'Floor' paving slab can be hidden.",
    "house.glb": "Door + two windows on the +Z (glTF) side. Material 'Window' is lightly emissive.",
    "tree.glb": "Recolour 'Leaves', 'LeavesLight', 'LeavesDark' for autumn variants.",
    "lantern.glb": "Lamp hangs on an arm towards +X. Material 'Lamp' is emissive; node 'Lamp' marks where to put a point light.",
    "fence.glb": "2 m segment along X, posts inset so segments tile every 2 m.",
    "wall.glb": "2 m stone wall segment along X (tiles every 2 m), ~2.5 m tall, one merlon per segment.",
    "tower.glb": "Octagonal watch tower, ~7.4 m with roof. Lit slit ('Window') faces +Z.",
    "gate.glb": "Gateway, 3.2 m opening along X, passage along Z. Material 'Fire' = four torches.",
    "stall.glb": "Market stall, customer side +Z. Recolour 'Awning' / 'AwningStripe' per variant.",
    "signpost.glb": "Crossroads post; arrow tips 'TipForge', 'TipStone', 'TipMarket'.",
    "smithy.glb": "Backdrop for forge.glb: same origin and yaw. Back wall, 7.6 m chimney stack, lean-to roof, 'Lamp' x2.",
    "house2.glb": "Two-storey house with a projecting upper bay on the +Z side; 'Window' is emissive.",
    "cypress.glb": "Tall narrow tree (~6 m).",
    "rock.glb": "Boulder ~1.1 m, instanced.",
    "tuft.glb": "Grass tuft ~0.4 m, instanced.",
    "flowers.glb": "Grass tuft with three flower heads, instanced.",
}
ORDER = ["character", "sword", "metin_stone", "forge", "blacksmith", "house", "tree", "lantern",
         "fence", "well", "crate", "banner", "wall", "tower", "gate", "stall", "signpost", "smithy",
         "house2", "cypress", "rock", "tuft", "flowers", "ruins", "stele", "deadtree", "glowshroom",
         "house3", "cart", "woodpile", "haystack", "pots", "beehives", "cinar", "cesme", "kahve", "kilim"]


def glb_json(path):
    with open(path, "rb") as f:
        f.read(12)
        n, _ = struct.unpack("<I4s", f.read(8))
        return json.loads(f.read(n))


def r(v):
    return [round(float(x), 3) for x in v]


def inspect(name):
    path = os.path.join(lib.OUT, name + ".glb")
    if not os.path.exists(path):
        return None
    j = glb_json(path)
    tris = 0
    for me in j.get("meshes", []):
        for p in me["primitives"]:
            acc = p.get("indices", p["attributes"]["POSITION"])
            tris += j["accessors"][acc]["count"] // 3
    parent = {}
    for i, n in enumerate(j["nodes"]):
        for c in n.get("children", []):
            parent[c] = i
    nodes = [{"name": n.get("name"), "parent": j["nodes"][parent[i]].get("name") if i in parent else None,
              "translation": r(n.get("translation", [0, 0, 0])),
              **({"rotation": r(n["rotation"])} if "rotation" in n else {}),
              "mesh": "mesh" in n} for i, n in enumerate(j["nodes"])]
    mats = []
    for m in j.get("materials", []):
        e = {"name": m["name"], "baseColorFactor": r(m.get("pbrMetallicRoughness", {}).get("baseColorFactor", [1, 1, 1, 1]))}
        if "emissiveFactor" in m:
            e["emissiveFactor"] = r(m["emissiveFactor"])
            s = m.get("extensions", {}).get("KHR_materials_emissive_strength", {}).get("emissiveStrength")
            if s:
                e["emissiveStrength"] = s
        mats.append(e)
    # re-import for a real bounding box
    lib.reset()
    bpy.ops.import_scene.gltf(filepath=path)
    bpy.context.view_layer.update()
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for ob in bpy.context.scene.objects:
        if ob.type == "MESH":
            for v in ob.data.vertices:
                p = ob.matrix_world @ v.co
                lo = Vector(map(min, lo, p))
                hi = Vector(map(max, hi, p))
    g = lambda p: [p.x, p.z, -p.y]                 # Blender -> glTF axes
    gmin, gmax = g(lo), g(hi)
    gmin[2], gmax[2] = gmax[2], gmin[2]
    info = {
        "file": name + ".glb", "bytes": os.path.getsize(path), "triangles": tris,
        "size_m": {"x": round(hi.x - lo.x, 3), "y": round(hi.z - lo.z, 3), "z": round(hi.y - lo.y, 3)},
        "bbox_min": r(gmin), "bbox_max": r(gmax),
        "up": "+Y", "forward": "+Z", "origin": "base centre (y=0 is the ground)",
        "nodes": nodes, "materials": mats, "extensionsUsed": j.get("extensionsUsed", []),
        "notes": NOTES.get(name + ".glb", ""),
    }
    print("VERIFY %-14s tris=%-5d bytes=%-6d size=%s minY=%.3f nodes=%s" % (
        name, tris, info["bytes"], info["size_m"], gmin[1], [n["name"] for n in nodes]))
    return info


def socket_test():
    lib.reset()
    bpy.ops.import_scene.gltf(filepath=os.path.join(lib.OUT, "character.glb"))
    bpy.ops.import_scene.gltf(filepath=os.path.join(lib.OUT, "sword.glb"))
    sw, so = bpy.data.objects["Sword"], bpy.data.objects["SwordSocket"]
    sw.parent = so
    sw.matrix_parent_inverse = Matrix.Identity(4)
    sw.matrix_basis = Matrix.Identity(4)
    lib.render("character_with_sword", view=(1.0, -0.75, 0.6))


def main():
    models = [m for m in (inspect(n) for n in ORDER) if m]
    manifest = {
        "generator": "assets/blender/*.py (Blender %s, headless)" % bpy.app.version_string,
        "units": "metres", "up": "+Y", "forward": "+Z (Blender -Y)",
        "conventions": "Origin at base centre on the ground plane. Flat shaded, no textures, colours in material baseColorFactor.",
        "models": models,
    }
    with open(os.path.join(lib.OUT, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=1)
    print("MANIFEST written with %d models" % len(models))
    try:
        socket_test()
    except Exception as e:
        print("socket test failed:", e)


if __name__ == "__main__":
    main()
