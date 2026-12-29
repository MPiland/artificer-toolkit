"""Builds the dice models the app loads. Needs Blender 5.2, no add-ons and no open window:

    blender -b --factory-startup -P apps/web/scripts/buildDiceModels.py -- apps/web/public/models

Each file holds one die named d<sides> whose faces belong to four named materials (body, edge,
number, accent). The app supplies the actual materials, so one model serves every dice style.
Empty nodes named value_<n> hold the orientation that shows that value upright to the viewer.
dice-grain.webp is the repeating metal grain the app lays over the body.
"""

import itertools
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

SLOTS = ["body", "edge", "number", "accent"]
BODY, EDGE, NUMBER, ACCENT = range(4)

# Which value sits on which face, by the direction the face points.
D10_NORMALS = [
    (0.4371, -0.8994, 0),
    (0.7073, -0.3435, -0.6178),
    (0, 0, -1),
    (-0.7073, -0.3435, -0.6178),
    (-0.4371, -0.8994, 0),
    (0.4371, 0.8994, 0),
    (0.7073, 0.3435, 0.6178),
    (0, 0, 1),
    (-0.7073, 0.3435, 0.6178),
    (-0.4371, 0.8994, 0),
]
FACES = {
    6: [
        ((0, 0, 1), 1),
        ((0, 1, 0), 3),
        ((1, 0, 0), 5),
        ((-1, 0, 0), 2),
        ((0, -1, 0), 4),
        ((0, 0, -1), 6),
    ],
    8: [
        ((0, 0, 1), 1),
        ((-0.8165, 0.4714, 0.3333), 4),
        ((-0.8165, -0.4714, -0.3333), 3),
        ((0, -0.9428, 0.3333), 2),
        ((0.8165, 0.4714, 0.3333), 6),
        ((0, 0.9428, -0.3333), 7),
        ((0, 0, -1), 8),
        ((0.8165, -0.4714, -0.3333), 5),
    ],
    10: list(zip(D10_NORMALS, (4, 0, 8, 2, 6, 3, 7, 1, 9, 5))),
    12: [
        ((0, -0.8943, -0.4475), 10),
        ((-0.8507, -0.2763, -0.4473), 11),
        ((-0.5257, -0.7237, 0.447), 6),
        ((0, 0, -1), 12),
        ((-0.8507, 0.2763, 0.4473), 5),
        ((0.5257, -0.7237, 0.447), 4),
        ((0.8507, -0.2763, -0.4473), 8),
        ((0, 0, 1), 1),
        ((-0.5257, 0.7237, -0.447), 9),
        ((0.5257, 0.7237, -0.447), 7),
        ((0.8507, 0.2763, 0.4473), 2),
        ((0, 0.8943, 0.4475), 3),
    ],
    20: [
        ((-0.3334, 0.5773, 0.7453), 13),
        ((-0.7454, 0.5773, -0.3334), 4),
        ((0.7453, 0.5774, 0.3333), 15),
        ((0.3333, 0.5774, -0.7454), 2),
        ((-0.3333, -0.5774, 0.7454), 19),
        ((-0.7453, -0.5774, -0.3333), 6),
        ((0.7454, -0.5773, 0.3334), 17),
        ((0.3334, -0.5773, -0.7453), 8),
        ((-0.8727, 0.3568, 0.3333), 11),
        ((-0.8727, -0.3569, 0.3333), 9),
        ((0.8727, 0.3569, -0.3333), 12),
        ((0.8727, -0.3568, -0.3333), 10),
        ((0.1273, 0.9342, 0.3333), 5),
        ((-0.1274, 0.9342, -0.3333), 18),
        ((0.1274, -0.9342, 0.3333), 3),
        ((-0.1273, -0.9342, -0.3333), 16),
        ((0, 0, 1), 1),
        ((0.6666, 0, 0.7454), 7),
        ((-0.6666, 0, -0.7454), 14),
        ((0, 0, -1), 20),
    ],
    100: list(zip(D10_NORMALS, (60, 40, 80, 20, 0, 90, 70, 10, 50, 30))),
}
# A d4 is read at its top corner, so its values belong to corners: 1, 2, 3, 4 in this order.
D4_CORNERS = [
    Vector(corner).normalized()
    for corner in (
        (0, 0, 1.6874),
        (-1.3777, -0.7956, -0.5626),
        (0, 1.591, -0.5624),
        (1.3778, -0.7954, -0.5625),
    )
]
D4_LEAN = math.radians(32)

# Number height, number height inside the gear, and gear radius, relative to the face's inscribed circle.
SIZES = {
    4: (0.70, 0, 0),
    6: (0.98, 0.74, 0.74),
    8: (0.98, 0.74, 0.82),
    10: (0.98, 0.70, 0.74),
    12: (0.92, 0.68, 0.80),
    20: (1.06, 0.70, 0.82),
    100: (0.84, 0.56, 0.74),
}
BEVELS = {4: 0.040, 6: 0.062, 8: 0.048, 10: 0.046, 12: 0.050, 20: 0.046, 100: 0.046}
# The face that carries the gear.
TOP_VALUE = {6: 6, 8: 8, 10: 0, 12: 12, 20: 20, 100: 0}


# ---------- Numbers: cut-steel digits drawn on a 6 x 10 grid ----------


def octagon(x0, y0, x1, y1, cut):
    return [
        (x0, y0 + cut),
        (x0 + cut, y0),
        (x1 - cut, y0),
        (x1, y0 + cut),
        (x1, y1 - cut),
        (x1 - cut, y1),
        (x0 + cut, y1),
        (x0, y1 - cut),
    ]


# fmt: off
SIX = [
    [(0, 1.5), (1.5, 0), (4.5, 0), (6, 1.5), (6, 4.8), (4.5, 6.3), (2, 6.3), (2, 7.6), (2.4, 8), (5.4, 8),
     (5.4, 10), (1.5, 10), (0, 8.5)],
    octagon(2, 2, 4, 4.3, 0.4),
]
DIGITS = {
    "0": [octagon(0, 0, 6, 10, 1.5), octagon(2, 2, 4, 8, 0.4)],
    "1": [[(1.6, 0), (3.8, 0), (3.8, 10), (2.3, 10), (0, 8.2), (0, 6.2), (1.6, 7.3)]],
    "2": [[(0, 0), (6, 0), (6, 2), (2.7, 2), (6, 5.7), (6, 8.5), (4.5, 10), (1.5, 10), (0, 8.5), (0, 6.9),
           (2, 6.9), (2, 7.6), (2.4, 8), (3.6, 8), (4, 7.6), (4, 6.5), (0, 2.1)]],
    "3": [[(0, 1.5), (1.5, 0), (4.5, 0), (6, 1.5), (6, 4.2), (5.2, 5), (6, 5.8), (6, 8.5), (4.5, 10), (1.5, 10),
           (0, 8.5), (0, 7.1), (2, 7.1), (2, 7.6), (2.4, 8), (3.6, 8), (4, 7.6), (4, 6.4), (3.6, 6), (2.1, 6),
           (2.1, 4), (3.6, 4), (4, 3.6), (4, 2.4), (3.6, 2), (2.4, 2), (2, 2.4), (2, 2.9), (0, 2.9)]],
    "4": [[(3.3, 0), (5.3, 0), (5.3, 2), (6.3, 2), (6.3, 3.9), (5.3, 3.9), (5.3, 10), (3.1, 10), (-0.3, 3.8),
           (-0.3, 2), (3.3, 2)],
          [(3.3, 3.9), (1.9, 3.9), (3.3, 6.5)]],
    "5": [[(0, 1.5), (1.5, 0), (4.5, 0), (6, 1.5), (6, 4.9), (4.5, 6.4), (2, 6.4), (2, 8), (5.7, 8), (5.7, 10),
           (0, 10), (0, 4.4), (3.6, 4.4), (4, 4), (4, 2.4), (3.6, 2), (2.4, 2), (2, 2.4), (2, 2.9), (0, 2.9)]],
    "6": SIX,
    "7": [[(1.1, 0), (3.4, 0), (6, 7.8), (6, 10), (0, 10), (0, 8), (3.8, 8)]],
    "8": [[(0, 1.5), (1.5, 0), (4.5, 0), (6, 1.5), (6, 4.2), (5.3, 5), (6, 5.8), (6, 8.5), (4.5, 10), (1.5, 10),
           (0, 8.5), (0, 5.8), (0.7, 5), (0, 4.2)],
          octagon(2, 2, 4, 4.1, 0.4),
          octagon(2, 5.9, 4, 8, 0.4)],
    "9": [[(6 - x, 10 - y) for x, y in loop] for loop in SIX],
}
# fmt: on
DIGIT_GAP = 1.1


def number_outlines(text, height):
    outlines, x = [], 0
    for digit in text:
        outlines += [[(px + x, py) for px, py in loop] for loop in DIGITS[digit]]
        x += (3.8 if digit == "1" else 6) + DIGIT_GAP
    middle = 5
    if text in ("6", "9"):
        # The bar underneath tells the two apart on a die that can land either way up.
        outlines.append([(0.4, -2.4), (5.6, -2.4), (5.6, -1.1), (0.4, -1.1)])
        middle = 4.2
    scale, half_width = height / 10, (x - DIGIT_GAP) / 2
    return [[((px - half_width) * scale, (py - middle) * scale) for px, py in loop] for loop in outlines]


def gear_outlines(radius, teeth=12):
    root, pitch, outer = radius * 0.87, 2 * math.pi / teeth, []
    for tooth in range(teeth):
        for offset, r in ((-0.30, root), (-0.20, radius), (0.20, radius), (0.30, root)):
            angle = (tooth + offset) * pitch
            outer.append((r * math.cos(angle), r * math.sin(angle)))
    hole = radius * 0.75
    inner = [(hole * math.cos(math.pi * i / 18), hole * math.sin(math.pi * i / 18)) for i in range(36)]
    return [outer, inner]


# ---------- Geometry ----------


def link(name, data):
    item = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(item)
    return item


def evaluated_mesh(item):
    return bpy.data.meshes.new_from_object(item.evaluated_get(bpy.context.evaluated_depsgraph_get()))


def prism(outlines, z0, z1, side, top, bottom):
    """Straight-sided solid from outlines; a slot of None leaves those faces out."""
    curve = bpy.data.curves.new("prism", "CURVE")
    curve.dimensions, curve.fill_mode, curve.extrude = "2D", "BOTH", (z1 - z0) / 2
    for outline in outlines:
        spline = curve.splines.new("POLY")
        spline.points.add(len(outline) - 1)
        spline.use_cyclic_u = True
        for point, (x, y) in zip(spline.points, outline):
            point.co = (x, y, 0, 1)
    item = link("prism", curve)
    mesh = evaluated_mesh(item)
    bpy.data.objects.remove(item)
    mesh.transform(Matrix.Translation((0, 0, (z0 + z1) / 2)))

    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    unwanted = []
    for face in bm.faces:
        slot = top if face.normal.z > 0.5 else bottom if face.normal.z < -0.5 else side
        face.smooth = False
        if slot is None:
            unwanted.append(face)
        else:
            face.material_index = slot
    bmesh.ops.delete(bm, geom=unwanted, context="FACES")
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def rivet(radius, height, segments=8):
    bm = bmesh.new()

    def ring(width, z):
        angles = [2 * math.pi * i / segments for i in range(segments)]
        return [bm.verts.new((width * math.cos(a), width * math.sin(a), z)) for a in angles]

    base, shoulder = ring(radius, 0), ring(radius * 0.72, height * 0.69)
    tip = bm.verts.new((0, 0, height))
    for i in range(segments):
        j = (i + 1) % segments
        bm.faces.new((base[i], base[j], shoulder[j], shoulder[i]))
        bm.faces.new((shoulder[i], shoulder[j], tip))
    for face in bm.faces:
        face.smooth, face.material_index = True, ACCENT
    mesh = bpy.data.meshes.new("rivet")
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def frame(right, up, normal, at=(0, 0, 0)):
    matrix = Matrix((right, up, normal)).transposed().to_4x4()
    matrix.translation = at
    return matrix


def inscribed_circle(corners, normal):
    """Centre and radius of the largest circle in a convex face, and its corners in order."""
    middle = sum(corners, Vector()) / len(corners)
    u = (corners[0] - middle).normalized()
    v = normal.cross(u)
    ring = sorted(corners, key=lambda c: math.atan2((c - middle).dot(v), (c - middle).dot(u)))

    def clearance(point):
        return min(normal.cross(b - a).normalized().dot(point - a) for a, b in zip(ring, ring[1:] + ring[:1]))

    centre, step = middle, 0.2
    while step > 1e-5:
        around = (centre + (u * x + v * y) * step for x in (-1, 0, 1) for y in (-1, 0, 1))
        better = max(around, key=clearance)
        if clearance(better) > clearance(centre) + 1e-9:
            centre = better
        else:
            step /= 2
    return centre, clearance(centre), ring


def solid_corners(normals):
    """Corners of the solid whose faces sit one unit out along each normal."""
    corners = []
    for planes in itertools.combinations(normals, 3):
        matrix = Matrix(planes)
        if abs(matrix.determinant()) < 1e-3:
            continue
        point = matrix.inverted() @ Vector((1, 1, 1))
        inside = all(n.dot(point) < 1.002 for n in normals)
        if inside and all((point - other).length > 0.02 for other in corners):
            corners.append(point)
    return corners


def blank_die(name, normals, corners, bevel, unit, depth):
    """The bevelled solid with a recessed panel on every face."""
    bm = bmesh.new()
    for corner in corners:
        bm.verts.new(corner)
    bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.dissolve_limit(bm, angle_limit=0.02, verts=bm.verts, edges=bm.edges)
    assert len(bm.faces) == len(normals), (name, len(bm.faces))
    bmesh.ops.bevel(
        bm,
        geom=bm.edges[:] + bm.verts[:],
        offset=bevel,
        segments=3,
        profile=0.5,
        affect="EDGES",
        material=EDGE,
    )
    panels = [face for face in bm.faces if face.material_index != EDGE]
    assert len(panels) == len(normals), (name, len(panels))
    for face in bm.faces:
        face.smooth = face.material_index == EDGE
    bmesh.ops.inset_individual(bm, faces=panels, thickness=0.026 * unit, depth=0)
    bmesh.ops.inset_individual(bm, faces=panels, thickness=0.010 * unit, depth=-depth)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def up_direction(sides, corners, centre, normal):
    """Which way is up for the number on a face."""
    if sides == 6:
        first = corners[0]
        nearest = min((corner - first for corner in corners[1:]), key=lambda edge: edge.length)
        up = first + nearest / 2 - centre
    elif sides in (10, 100):
        up = max(corners, key=lambda corner: corner.length) - centre
    else:
        up = max(corners, key=lambda corner: (round(corner.z, 2), round(corner.x, 2))) - centre
    return (up - normal * up.dot(normal)).normalized()


def add_grain_coordinates(bm, normals, unit):
    """Lays the grain flat on each face at one scale across the set; a shift per face hides the repeat."""
    # Curves bring an empty set of coordinates along; the app reads the first set, so clear it.
    for stray in list(bm.loops.layers.uv.values()):
        bm.loops.layers.uv.remove(stray)
    layer = bm.loops.layers.uv.new("grain")
    for face in bm.faces:
        index = max(range(len(normals)), key=lambda i: normals[i].dot(face.normal))
        u = normals[index].orthogonal().normalized()
        v = normals[index].cross(u)
        for loop in face.loops:
            at = loop.vert.co
            loop[layer].uv = (
                at.dot(u) / unit * 0.5 + index * 0.37,
                at.dot(v) / unit * 0.5 + index * 0.61,
            )


def build(sides):
    if sides == 4:
        normals, values = [-corner for corner in D4_CORNERS], [None] * 4
    else:
        normals = [Vector(normal).normalized() for normal, _ in FACES[sides]]
        values = [value for _, value in FACES[sides]]
    solid = solid_corners(normals)
    # The app scales every die to one radius; this keeps edges, rivets and cuts one size across the set.
    unit = max(corner.length for corner in solid) / 1.258
    depth = 0.022 * unit
    die = link(f"d{sides}", blank_die(f"d{sides}", normals, solid, BEVELS[sides] * unit, unit, depth))
    materials = [bpy.data.materials.new(slot) for slot in SLOTS]
    for material in materials:
        die.data.materials.append(material)

    cuts, parts, poses = bmesh.new(), bmesh.new(), {}

    def add(target, mesh, at):
        mesh.transform(at)
        target.from_mesh(mesh)

    def engrave(text, height, at):
        add(cuts, prism(number_outlines(text, height), -0.030 * unit, 0.06 * unit, BODY, BODY, NUMBER), at)

    number_size, geared_number_size, gear_size = SIZES[sides]
    for normal, value in zip(normals, values):
        corners = [corner for corner in solid if normal.dot(corner) > 0.998]
        centre, radius, ring = inscribed_circle(corners, normal)
        floor = centre - normal * depth
        if sides == 4:
            for corner in corners:
                index = min(range(4), key=lambda i: (D4_CORNERS[i] - corner.normalized()).length)
                up = (corner - centre).normalized()
                at = frame(up.cross(normal), up, normal, floor + (corner - centre) * 0.42)
                engrave(str(index + 1), number_size * radius, at)
                if index + 1 not in poses:
                    # Corner towards the viewer, leaned back so the number on this face reads clearly.
                    axis = corner.normalized()
                    y = -(centre - axis * centre.dot(axis)).normalized()
                    poses[index + 1] = frame(y.cross(axis), y, axis) @ Matrix.Rotation(D4_LEAN, 4, "X")
        else:
            up = up_direction(sides, corners, centre, normal)
            at = frame(up.cross(normal), up, normal, floor)
            text = "00" if (sides, value) == (100, 0) else str(value)
            if value == TOP_VALUE[sides]:
                engrave(text, geared_number_size * radius, at)
                gear = gear_outlines(gear_size * radius)
                add(parts, prism(gear, -0.004 * unit, 0.016 * unit, ACCENT, ACCENT, None), at)
            else:
                engrave(text, number_size * radius, at)
            poses[value] = frame(up.cross(normal), up, normal)
        for i, corner in enumerate(ring):
            before, after = ring[i - 1] - corner, ring[(i + 1) % len(ring)] - corner
            inward = (before.normalized() + after.normalized()).normalized()
            reach = 0.118 * unit / math.sin(before.angle(after) / 2)
            right = normal.orthogonal().normalized()
            at = frame(right, normal.cross(right), normal, floor + (corner - centre) + inward * reach)
            add(parts, rivet(0.030 * unit, 0.0186 * unit), at)

    cutter = link("cutter", bpy.data.meshes.new("cutter"))
    cuts.to_mesh(cutter.data)
    cuts.free()
    for material in materials:
        cutter.data.materials.append(material)
    engraving = die.modifiers.new("engrave", "BOOLEAN")
    engraving.operation, engraving.solver = "DIFFERENCE", "EXACT"
    engraving.object, engraving.material_mode = cutter, "TRANSFER"

    parts_mesh = bpy.data.meshes.new("parts")
    parts.to_mesh(parts_mesh)
    parts.free()
    bm = bmesh.new()
    bm.from_mesh(evaluated_mesh(die))
    bm.from_mesh(parts_mesh)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-4 * unit, edges=bm.edges)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    add_grain_coordinates(bm, normals, unit)
    finished = bpy.data.meshes.new(f"d{sides}")
    bm.to_mesh(finished)
    bm.free()
    for material in materials:
        finished.materials.append(material)
    bpy.data.objects.remove(cutter)
    die.modifiers.clear()
    die.data = finished

    for value, pose in sorted(poses.items()):
        link(f"value_{value}", None).matrix_world = pose


# ---------- Metal grain ----------


def save_grain(path, size=256, dents=9):
    """Repeating normal map of overlapping hammer dents."""
    random = np.random.default_rng(7)
    grid = np.arange(size) / size
    x, y = np.meshgrid(grid, grid)
    nearest = np.full((2, size, size), 9.0)
    for cell in itertools.product(range(dents), repeat=2):
        dent_x, dent_y = (np.array(cell) + 0.5 + random.uniform(-0.38, 0.38, 2)) / dents
        dx = (x - dent_x + 0.5) % 1 - 0.5
        dy = (y - dent_y + 0.5) % 1 - 0.5
        distance = np.hypot(dx, dy) * dents
        nearest = np.sort(np.concatenate((nearest, distance[None])), axis=0)[:2]
    height = np.clip(nearest[0], 0, 0.75) ** 2 + 0.05 * np.minimum(nearest[1] - nearest[0], 0.3)
    for _ in range(3):
        height = (height * 2 + sum(np.roll(height, shift, axis) for shift in (1, -1) for axis in (0, 1))) / 6
    slope = size / dents * 0.5
    normal = np.stack(
        (
            (np.roll(height, 1, 1) - np.roll(height, -1, 1)) * slope,
            (np.roll(height, 1, 0) - np.roll(height, -1, 0)) * slope,
            np.ones_like(height),
        ),
        -1,
    )
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    image = bpy.data.images.new("dice-grain", size, size)
    image.colorspace_settings.name = "Non-Color"
    image.pixels = np.concatenate((normal * 0.5 + 0.5, np.ones((size, size, 1))), -1).ravel().tolist()
    image.file_format = "WEBP"
    image.save(filepath=path, quality=88)


def main():
    output = os.path.abspath(sys.argv[sys.argv.index("--") + 1])
    save_grain(os.path.join(output, "dice-grain.webp"))
    for sides in SIZES:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        build(sides)
        path = os.path.join(output, f"d{sides}.glb")
        bpy.ops.export_scene.gltf(
            filepath=path,
            export_format="GLB",
            export_yup=False,
            export_apply=False,
            export_animations=False,
            export_skins=False,
            export_morph=False,
            export_cameras=False,
            export_lights=False,
        )
        print(f"BUILT d{sides} {os.path.getsize(path)} bytes")


main()
