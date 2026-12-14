"""Build curtain source assets with blender -b -P scripts/build-curtains.py -- OUTPUT.

Copy the GLBs to public/models and convert the PNGs to 384px WebPs named
Furniture-<asset>.webp in public/previews/studio.
"""
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector

OUTPUT = Path(sys.argv[sys.argv.index('--') + 1])
OUTPUT.mkdir(parents=True, exist_ok=True)


def material(name, color, roughness, metalness=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = next(node for node in mat.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    for key, value in [('Base Color', (*color, 1)), ('Roughness', roughness), ('Metallic', metalness)]:
        shader.inputs[key].default_value = value
    return mat


def panel(name, start, end, fabric, hem, phase):
    columns, rows = 57, 19
    verts, faces = [], []
    for j in range(rows):
        v = j / (rows - 1)
        for i in range(columns):
            u = i / (columns - 1)
            angle = u * math.tau * 6 + phase + .23 * math.sin(v * math.pi)
            fold = (.026 + .018 * v) * (math.cos(angle) + .16 * math.cos(angle * 2))
            x = start + (end - start) * u + .024 * v * (u - .5)
            z = 2.11 - v * 2.105 + .007 * math.cos(angle) * v ** 8
            verts.append((x, -.038 + fold, z))
    for j in range(rows - 1):
        for i in range(columns - 1):
            k = j * columns + i
            faces.append((k, k + columns, k + columns + 1, k + 1))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(fabric)
    mesh.materials.append(hem)
    uv = mesh.uv_layers.new()
    for face in mesh.polygons:
        face.use_smooth = True
        row, column = divmod(face.index, columns - 1)
        face.material_index = int(row == rows - 2 or column in (0, columns - 2))
        for loop in face.loop_indices:
            j, i = divmod(mesh.loops[loop].vertex_index, columns)
            uv.data[loop].uv = (i / (columns - 1), 1 - j / (rows - 1))

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.shape_key_add(name='Basis')
    wave = obj.shape_key_add(name='Fabric Wave')
    for index, vertex in enumerate(wave.data):
        j, i = divmod(index, columns)
        v, u = j / (rows - 1), i / (columns - 1)
        vertex.co.y += .014 * v ** 1.65 * math.sin(u * math.tau * 1.65 + v * 2.1 + phase)


    return obj


def cylinder(name, start, end, radius, mat):
    a, b = Vector(start), Vector(end)
    direction = b - a
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=radius, depth=direction.length,
                                      location=(a + b) / 2)
    obj = bpy.context.object
    obj.name = name
    obj.rotation_euler = direction.to_track_quat('Z', 'Y').to_euler()
    obj.data.materials.append(mat)
    for polygon in obj.data.polygons:
        polygon.use_smooth = len(polygon.vertices) == 4


def join_meshes(objects, name):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[-1]
    bpy.ops.object.join()
    result = bpy.context.object
    result.name = name
    return result


def aim(camera, point):
    camera.rotation_euler = (Vector(point) - camera.location).to_track_quat('-Z', 'Y').to_euler()


def build(asset, color, open_pair):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    fabric = material('upholstery', color, .92)
    hem = material('upholstery hem', tuple(c * .86 for c in color), .96)
    metal = material('metal', (.21, .135, .071) if open_pair else (.065, .062, .057), .31, .72)
    extents = [(-.84, -.32), (.32, .84)] if open_pair else [(-.84, -.011), (.011, .84)]
    for side, (left, right) in enumerate(extents):
        group = bpy.data.objects.new(('Curtain Draw Left', 'Curtain Draw Right')[side], None)
        bpy.context.collection.objects.link(group)
        group['curtain_side'] = -1 if side == 0 else 1
        fabric_panel = panel(f'Curtain panel {side + 1}', left, right, fabric, hem, side * 1.2)
        fabric_panel.parent = group
        rings = []
        for i in range(7):
            x = left + (right - left) * (i + .18) / 6.36
            bpy.ops.mesh.primitive_torus_add(major_segments=12, minor_segments=6,
                major_radius=.028, minor_radius=.004, location=(x, -.032, 2.146),
                rotation=(0, math.pi / 2, 0))
            obj = bpy.context.object
            obj.name = 'Hanging ring'
            obj.data.materials.append(metal)
            rings.append(obj)
        join_meshes(rings, 'Curtain rings').parent = group
    cylinder('Rod', (-.9, -.032, 2.15), (.9, -.032, 2.15), .014, metal)
    for x, sign in [(-.9, -1), (.9, 1)]:
        cylinder('Finial', (x, -.032, 2.15), (x + .04 * sign, -.032, 2.15), .026, metal)
        bracket = x * .94
        cylinder('Bracket', (bracket, -.032, 2.15), (bracket, .081, 2.15), .010, metal)
        cylinder('Wall plate', (bracket, .077, 2.15), (bracket, .09, 2.15), .028, metal)
    hardware = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH' and obj.parent is None]
    join_meshes(hardware, 'Curtain rod and hardware')

    bpy.ops.export_scene.gltf(filepath=str(OUTPUT / f'{asset}.glb'), export_format='GLB',
                              export_animations=False, export_morph=True, export_morph_normal=True, export_extras=True)

    scene = bpy.context.scene
    bpy.ops.object.camera_add(location=(2.65, -6.1, 2.4))
    scene.camera = bpy.context.object
    aim(scene.camera, (0, 0, 1.085))
    scene.camera.data.type = 'ORTHO'
    scene.camera.data.ortho_scale = 2.56
    try:
        scene.render.engine = 'BLENDER_WORKBENCH'
    except TypeError as error:
        raise RuntimeError('Workbench engine is needed for curtain preview rendering') from error
    shading = scene.display.shading
    shading.color_type = 'MATERIAL'
    shading.show_cavity = True
    shading.cavity_type = 'BOTH'
    shading.show_shadows = True
    scene.render.film_transparent = True
    scene.render.resolution_x = 384
    scene.render.resolution_y = 384
    scene.render.resolution_percentage = 100
    scene.render.filepath = str(OUTPUT / f'{asset}.png')
    bpy.ops.render.render(write_still=True)


build('curtain_linen', (.68, .52, .34), True)
build('curtain_blackout', (.125, .217, .239), False)
