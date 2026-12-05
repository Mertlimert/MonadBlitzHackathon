"""Shared low-poly construction helpers for the Demirci asset pipeline.

Run any model script headless:  blender -b -P assets/blender/<model>.py
Conventions: 1 unit = 1 m, Z up in Blender, model front faces Blender -Y
(= glTF +Z after the +Y-up export), origin at base centre.
"""
import bpy, bmesh, math, os, random
from mathutils import Matrix, Vector, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.dirname(HERE)
OUT = os.path.normpath(os.path.join(ASSETS, "..", "web", "public", "models"))
PREV = os.path.join(ASSETS, "previews")

_WORLD = {}  # object name -> world location (parents never rotate, except sockets)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _WORLD.clear()


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


def mat(name, color, rough=0.8, metal=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*srgb(color), 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*srgb(emit), 1)
        b.inputs["Emission Strength"].default_value = strength
    m.diffuse_color = (*srgb(color), 1)
    return m


def _rot(rot):
    return Euler([math.radians(a) for a in rot], "XYZ").to_matrix().to_4x4()


def empty(name, loc=(0, 0, 0), parent=None, rot=(0, 0, 0), size=0.1):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_size = size
    bpy.context.scene.collection.objects.link(ob)
    _place(ob, Vector(loc), parent)
    ob.rotation_euler = Euler([math.radians(a) for a in rot], "XYZ")
    return ob


def _place(ob, world, parent):
    _WORLD[ob.name] = world.copy()
    if parent is not None:
        ob.parent = parent
        ob.location = world - _WORLD[parent.name]
    else:
        ob.location = world


class Mesh:
    """Accumulates convex chunks in world space, then becomes one object."""

    def __init__(self):
        self.bm = bmesh.new()
        self.mats = []

    def _mi(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def _done(self, verts, m):
        faces = list({f for v in verts for f in v.link_faces})
        c = Vector()
        for v in verts:
            c += v.co
        c /= len(verts)
        mi = self._mi(m)
        for f in faces:
            f.normal_update()
            if f.normal.dot(f.calc_center_median() - c) < 0:
                f.normal_flip()
            f.material_index = mi
            f.smooth = False
        return faces

    def box(self, c, s, m, rot=(0, 0, 0), top=(1, 1), off=(0, 0), pivot="c"):
        """Box of size s. top scales the +Z face, off shifts it (metres).
        pivot 'c' = c is the centre, 'b' = c is the base centre."""
        vs = bmesh.ops.create_cube(self.bm, size=1.0)["verts"]
        M = Matrix.Translation(c) @ _rot(rot)
        for v in vs:
            x, y, z = v.co
            t = z > 0
            x *= s[0] * (top[0] if t else 1)
            y *= s[1] * (top[1] if t else 1)
            if t:
                x += off[0]
                y += off[1]
            z = z * s[2] + (s[2] / 2 if pivot == "b" else 0)
            v.co = M @ Vector((x, y, z))
        return self._done(vs, m)

    def cyl(self, c, r, h, m, n=8, r2=None, rot=(0, 0, 0), scale=(1, 1), off=(0, 0), spin=0.0):
        """N-gon prism / frustum / cone (r2=0) standing on base centre c along local +Z."""
        r2 = r if r2 is None else r2
        bm = self.bm
        M = Matrix.Translation(c) @ _rot(rot)
        a0 = math.radians(spin)
        ring = lambda rad, z, o: [
            bm.verts.new(M @ Vector((math.cos(a0 + 2 * math.pi * i / n) * rad * scale[0] + o[0],
                                     math.sin(a0 + 2 * math.pi * i / n) * rad * scale[1] + o[1], z)))
            for i in range(n)]
        b = ring(r, 0, (0, 0))
        bm.faces.new(b)
        if r2 > 1e-6:
            t = ring(r2, h, off)
            bm.faces.new(t)
            for i in range(n):
                j = (i + 1) % n
                bm.faces.new((b[i], b[j], t[j], t[i]))
            vs = b + t
        else:
            a = bm.verts.new(M @ Vector((off[0], off[1], h)))
            for i in range(n):
                bm.faces.new((b[i], b[(i + 1) % n], a))
            vs = b + [a]
        return self._done(vs, m)

    def hull(self, pts, m):
        """Convex hull of points."""
        bm = self.bm
        vs = [bm.verts.new(p) for p in pts]
        bmesh.ops.convex_hull(bm, input=vs)
        used = []
        for v in vs:
            if not v.is_valid:
                continue
            if v.link_faces:
                used.append(v)
            else:
                bm.verts.remove(v)
        return self._done(used, m)

    def ico(self, c, r, m, sub=1, scale=(1, 1, 1), rot=(0, 0, 0), jitter=0.0, seed=0):
        vs = bmesh.ops.create_icosphere(self.bm, subdivisions=sub, radius=r)["verts"]
        rnd = random.Random(seed)
        M = Matrix.Translation(c) @ _rot(rot)
        for v in vs:
            p = v.co * (1 + rnd.uniform(-jitter, jitter))
            v.co = M @ Vector((p.x * scale[0], p.y * scale[1], p.z * scale[2]))
        return self._done(vs, m)

    def loft(self, rings, m):
        """Closed skin through rings of points (a 1-point ring is a tip)."""
        bm = self.bm
        vr = [[bm.verts.new(p) for p in ring] for ring in rings]
        faces = []
        for a, b in zip(vr, vr[1:]):
            n = max(len(a), len(b))
            for i in range(n):
                j = (i + 1) % n
                if len(a) == 1:
                    faces.append(bm.faces.new((a[0], b[i], b[j])))
                elif len(b) == 1:
                    faces.append(bm.faces.new((a[i], a[j], b[0])))
                else:
                    faces.append(bm.faces.new((a[i], a[j], b[j], b[i])))
        for end in (vr[0], vr[-1]):
            if len(end) > 2:
                faces.append(bm.faces.new(end))
        bmesh.ops.recalc_face_normals(bm, faces=faces)
        mi = self._mi(m)
        for f in faces:
            f.material_index = mi
            f.smooth = False
        return faces

    def tris(self):
        return sum(len(f.verts) - 2 for f in self.bm.faces)

    def finish(self, name, origin=(0, 0, 0), parent=None, local=False):
        """Create the object. origin = world position of the object's origin (joint).
        local=True: geometry is already in the parent's local space (origin ignored)."""
        o = Vector(origin)
        if not local:
            for v in self.bm.verts:
                v.co -= o
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        if local:
            ob.parent = parent
            _WORLD[ob.name] = _WORLD[parent.name].copy()
        else:
            _place(ob, o, parent)
        return ob


def scene_tris():
    n = 0
    for ob in bpy.context.scene.objects:
        if ob.type == "MESH":
            n += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    return n


def export(name):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", export_yup=True, export_apply=True,
        export_animations=False, export_cameras=False, export_lights=False,
        export_extras=False, use_selection=False)
    print("EXPORTED %s  tris=%d  bytes=%d" % (name, scene_tris(), os.path.getsize(path)))
    return path


def render(name, view=(0.62, -1.0, 0.8), res=512, suffix=""):
    """Quick EEVEE preview, 3/4 view from the front-right and above."""
    os.makedirs(PREV, exist_ok=True)
    sc = bpy.context.scene
    bpy.context.view_layer.update()
    lo = Vector((1e9,) * 3)
    hi = Vector((-1e9,) * 3)
    for ob in sc.objects:
        if ob.type != "MESH":
            continue
        for v in ob.data.vertices:
            p = ob.matrix_world @ v.co
            lo = Vector(map(min, lo, p))
            hi = Vector(map(max, hi, p))
    ctr = (lo + hi) / 2
    rad = (hi - lo).length / 2
    # ground + lights + camera (added after export so they never reach the .glb)
    extra = []
    gm = bmesh.new()
    bmesh.ops.create_grid(gm, x_segments=1, y_segments=1, size=60)
    me = bpy.data.meshes.new("_ground")
    gm.to_mesh(me)
    gm.free()
    me.materials.append(mat("_Ground", "#8f8a7c", rough=1.0))
    g = bpy.data.objects.new("_ground", me)
    g.location = (0, 0, min(lo.z, 0) - 0.002)
    sc.collection.objects.link(g)
    extra.append(g)
    w = bpy.data.worlds.new("_W")
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.62, 0.66, 0.74, 1)
    bg.inputs[1].default_value = 0.9
    sc.world = w
    sun = bpy.data.objects.new("_sun", bpy.data.lights.new("_sun", "SUN"))
    sun.data.energy = 3.2
    sun.data.color = (1.0, 0.93, 0.82)
    sun.data.angle = math.radians(4)
    sun.rotation_euler = Euler((math.radians(52), 0, math.radians(-38)), "XYZ")
    sc.collection.objects.link(sun)
    extra.append(sun)
    cam = bpy.data.objects.new("_cam", bpy.data.cameras.new("_cam"))
    cam.data.angle = math.radians(30)
    d = Vector(view).normalized()
    cam.location = ctr + d * (rad / math.sin(math.radians(15)) * 1.08)
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    cam.data.clip_end = 500
    sc.collection.objects.link(cam)
    extra.append(cam)
    sc.camera = cam
    sc.render.engine = "BLENDER_EEVEE_NEXT"
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "Standard"
    try:
        sc.eevee.taa_render_samples = 16
    except Exception:
        pass
    sc.render.image_settings.file_format = "PNG"
    sc.render.filepath = os.path.join(PREV, name + suffix + ".png")
    bpy.ops.render.render(write_still=True)
    for ob in extra:
        bpy.data.objects.remove(ob, do_unlink=True)
    print("RENDERED", sc.render.filepath)
