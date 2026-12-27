"""Run blender -b "artifacts/hero-apartment/RoomSketch Apartment.blend" -P scripts/export-hero.py"""
from pathlib import Path
import bpy

if not bpy.app.background:
    raise RuntimeError("Use a background copy")
groups = {}
for collection in ('Shell','Cutaway','Furniture','Upper cabinets'):
    for obj in bpy.data.collections[collection].objects:
        if obj.type != 'MESH':
            continue
        key = 'Structure' if collection in ('Shell','Cutaway') else 'Fixtures'
        if collection=='Furniture':
            if len(obj.data.vertices)>100 and obj.location.z < .01:
                key = obj.name
            for prefix, host in [('Scatter cushion','Dune Sofa'),('Folded quilt','Pearl Bed'),('Quilt seam','Pearl Bed'),
                ('Stacked Art Books','Round Travertine Table · 60″'),('Cloud Vase','Round Travertine Table · 60″'),
                ('Olive Arrangement','Cloud Basket Console'),('Mushroom Table Lamp','Marais Cane Cabinet')]:
                if obj.name.startswith(prefix):
                    key = host
            key = {'Stacked Art Books.001':'Cloud Basket Console','Olive Arrangement.001':'Round Travertine Table · 60″.001',
                   'Mushroom Table Lamp.001':'Marais Cane Cabinet.001'}.get(obj.name,key)
        groups.setdefault(key,[]).append(obj)

bpy.ops.object.select_all(action='DESELECT')
for key,objects in groups.items():
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.convert(target='MESH')
    if len(objects)>1:
        bpy.ops.object.join()
    obj=bpy.context.object
    obj.name=key
    if key not in ('Structure','Fixtures'):
        obj['label']=key.split('.')[0].split(' ·')[0]
    bpy.ops.object.select_all(action='DESELECT')
    groups[key]=obj
for obj in groups.values():
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(Path(__file__).resolve().parents[1]/'public/landing/apartment/live.glb'),
    use_selection=True,export_extras=True,export_texcoords=False,export_animations=False,
    export_draco_mesh_compression_enable=True)
