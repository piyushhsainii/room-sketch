"""Build the compact-home furniture library in metres. Run from the repo root:
blender -b --factory-startup -t 4 -P scripts/build-compact-homes.py
Requires the project's sharp dependency. The model stage also supports Blender
MCP: call model(root) in an isolated namespace. Never save the active project.
"""
from pathlib import Path
import json
import math
import subprocess

import bpy
import bmesh
from mathutils import Vector, Matrix

# Blender +Y faces the user (glTF -Z). Rear-panel plane at y=0; normalise
# each mesh to a centred footprint and a floor pivot during finalisation.
FINISHES = {
    'sage': ('858b79', .58, 0), 'plinth': ('45493e', .78, 0),
    'brass': ('b89c67', .3, .65), 'stone': ('eee9df', .32, .04),
    'oak': ('b29a78', .65, 0), 'walnut': ('805336', .54, 0),
    'porcelain': ('f3f0e9', .22, .02), 'steel': ('a4aaae', .32, .65),
    'glass': ('202726', .2, .15), 'mirror': ('bccfd3', .12, .46),
    'water': ('50878c', .2, .1), 'indigo': ('374951', .55, 0),
    'linen': ('c59168', .86, 0), 'light': ('fcd599', .28, .05),
}


def linear(c):
    return c / 12.92 if c < .04045 else ((c + .055) / 1.055) ** 2.4


def finish(name):
    color, rough, metal = FINISHES[name]
    rgba = tuple(linear(c / 255) for c in bytes.fromhex(color)) + (1,)
    mat = bpy.data.materials.new(name)
    mat.diffuse_color, mat.roughness, mat.metallic = rgba, rough, metal
    mat.use_nodes = True
    node = mat.node_tree.nodes.get("Principled BSDF")
    node.inputs['Base Color'].default_value = rgba
    node.inputs['Roughness'].default_value = rough
    node.inputs['Metallic'].default_value = metal
    return mat


class Piece:
    def __init__(self, id, label, category, icon, finish, aliases, rooms, lift=0):
        self.id = 'compact_' + id
        self.info = dict(label=label, category=category, icon=icon, finish=finish,
                         aliases=aliases.split('|'), rooms=rooms.split('|'), lift=lift)
        self.bm = bmesh.new()
        self.slots = []

    def part(self, bm, name, transform, radius=0):
        if name not in self.slots:
            self.slots.append(name)
        if radius:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=radius, segments=3,
                            affect='EDGES', clamp_overlap=True)
        bm.transform(transform)
        lookup = {v: self.bm.verts.new(v.co) for v in bm.verts}
        for f in bm.faces:
            face = self.bm.faces.new([lookup[v] for v in f.verts])
            face.material_index = self.slots.index(name)
            face.smooth = f.smooth
        bm.free()

    def box(self, m, x, y, z, w, d, h, r=.003):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        bm.transform(Matrix.Diagonal((w, d, h, 1)))
        self.part(bm, m, Matrix.Translation((x, y, z)), min(r, min(w,d,h)*.42))

    def rod(self, m, a, b, r, top=None, n=16):
        delta = Vector(b) - Vector(a)
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=n,
                              radius1=r, radius2=r if top is None else top, depth=delta.length)
        for face in bm.faces:
            face.smooth = len(face.verts) == 4
        self.part(bm, m, Matrix.Translation((Vector(a) + Vector(b)) / 2)
                  @ delta.to_track_quat('Z', 'Y').to_matrix().to_4x4())

    def lathe(self, m, x, y, rings, n=40, power=1):
        # Radii vary along height, including the inside of vessels.
        bm = bmesh.new()
        rows = []
        def curve(u):
            return math.copysign(abs(u) ** power, u)
        for z, rx, ry in rings:
            rows.append([bm.verts.new((x + rx*curve(math.cos(i*math.tau/n)),
                                       y + ry*curve(math.sin(i*math.tau/n)), z)) for i in range(n)])
        for a,b in zip(rows,rows[1:]):
            for i in range(n):
                bm.faces.new((a[i-1],a[i],b[i],b[i-1])).smooth = True
        bm.faces.new(list(reversed(rows[0])))
        bm.faces.new(rows[-1])
        self.part(bm,m,Matrix.Identity(4))

    def finish(self, collection, materials, manifest):
        bm = self.bm
        mins, maxs = (Vector([fn(v.co[i] for v in bm.verts) for i in range(3)]) for fn in (min, max))
        w,d,h = [round(v,4) for v in (maxs-mins)]
        bm.transform(Matrix.Translation((-(mins.x+maxs.x)/2, -(mins.y+maxs.y)/2, -mins.z)))
        mesh = bpy.data.meshes.new(self.id)
        obj = bpy.data.objects.new(self.id, mesh)
        collection.objects.link(obj)
        obj['assetKey'] = self.id
        for name in self.slots:
            mesh.materials.append(materials[name])
        bm.normal_update()
        bm.to_mesh(mesh)
        bm.free()
        manifest[self.id] = dict(**self.info, width=w, depth=d, height=h)


def cabinet(a,w,h,d):
    a.box('plinth',0,(d-.08)/2,.055,w-.045,d-.08,.11,.002)
    a.box('sage',0,(d-.05)/2,(h+.1)/2,w,d-.05,h-.10,.004)


def shaker(a,x,y,z,w,h,vertical=True,material='sage'):
    a.box(material,x,y,z,w,.018,h,.003)
    for s in [-1,1]:
        a.box(material,x+s*(w-.038)/2,y+.012,z,.038,.01,h,.002)
        a.box(material,x,y+.012,z+s*(h-.038)/2,w-.076,.01,.038,.002)
    if vertical:
        a.box('brass',x+w*.32,y+.025,z,.014,.03,min(.22,h*.45))
    else:
        a.box('brass',x,y+.025,z,min(.24,w*.6),.03,.014)


def kitchen():
    def unit(id,label,aliases,lift=0):
        return Piece(id,label,'kitchen','Archive','sage, brushed brass and pale stone',
                     aliases,'kitchen',lift)

    # Two perpendicular runs share an inner vertex. No full square block
    # across the inside corner: the two return doors sit on the short legs.
    for upper in [False,True]:
        a = unit('upper_corner' if upper else 'base_corner',
                 'Corner wall cabinet' if upper else 'L-shaped corner base',
                 'corner cupboard|upper corner' if upper else 'corner base cabinet|corner worktop',
                 1.45 if upper else 0)
        w,d,h = (.64,.34,.72) if upper else (.9,.60,.90)
        foot = 0 if upper else .10
        for i in range(2):
            def side(m,x,y,z,u,v,t,r=.002):
                if i:
                    a.box(m,y,x,z,v,u,t,r)
                else:
                    a.box(m,x,y,z,u,v,t,r)
            start = d if i else 0
            side('sage',(start+w)/2,(d-.04)/2,(h+foot)/2,w-start,d-.04,h-foot)
            if i:
                side('sage',d-.02,(d-.04)/2,(h+foot)/2,.04,d-.04,h-foot)
            if not upper:
                side('stone',(start+w)/2,d/2,.917,w-start,d,.034,.002)
                side('plinth',(start+w)/2,(d-.07)/2,.05,w-start,d-.07,.10)
            x=(d+w)/2
            side('sage',x,d-.032,(h+foot)/2,w-d-.008,.016,h-foot-.016)
            for s in [-1,1]:
                side('sage',x+s*((w-d)/2-.02),d-.02,(h+foot)/2,.03,.008,h-foot-.022)
                side('sage',x,d-.02,(h+foot)/2+s*((h-foot)/2-.026),w-d-.068,.008,.03)
            side('brass',w-.069,d-.012,.16 if upper else .68,.014,.024,.125)
        yield a

    a=unit('drawer_base','Drawer base cabinet','drawers|prep counter|drawer bank')
    cabinet(a,.45,.90,.60)
    for z,h in [(.27,.33),(.595,.307),(.824,.138)]:
        shaker(a,0,.56,z,.438,h,False)
    a.box('stone',0,.30,.917,.45,.60,.034,.004)
    yield a

    a=unit('pullout_pantry','Tall pull-out pantry','larder|tall pantry|pullout cabinet')
    cabinet(a,.35,2.17,.60)
    shaker(a,0,.56,1.135,.34,2.05)
    a.box('brass',.11,.587,1.135,.016,.024,.50)
    for j in range(6):
        a.box('plinth',0,.571,1.86+j*.013,.16,.003,.005,.001)
    yield a

    a=unit('appliance_tower','Oven and microwave tower','appliance tower|built in oven|microwave')
    cabinet(a,.60,2.17,.60)
    for z,h in [(.227,.238),(.474,.242),(1.886,.554)]:
        shaker(a,0,.56,z,.588,h,False)
    for z,h in [(.89,.57),(1.39,.405)]:
        a.box('glass',0,.565,z,.586,.026,h,.009)
        a.box('indigo',0,.579,z-.04,.51,.008,h-.154,.004)
        a.box('steel',0,.59,z+h/2-.103,.50,.02,.021)
        a.box('glass',0,.582,z+h/2-.05,.129,.006,.04)
        for x in [-.21,.21]:
            a.rod('steel',(x,.578,z+h/2-.05),(x,.596,z+h/2-.05),.024)
        for i in range(4):
            a.box('light',-.03+.02*i,.586,z+h/2-.05,.009,.003,.014,.001)
        for j in range(3):
            a.box('plinth',0,.584,z-h/2+.014+j*.008,.46,.003,.003,.0008)
    yield a

    for tall in [False,True]:
        a=unit('end_panel' if tall else 'filler_panel',
               'Tall cabinet end panel' if tall else 'Base cabinet filler',
               'side panel|end cap' if tall else 'filler panel|gap cover')
        h,w=(2.17,.025) if tall else (.90,.05)
        a.box('sage',0,.30,h/2,w,.60,h)
        if not tall:
            a.box('stone',0,.30,.917,w,.60,.034,.002)
        yield a


def bathroom():
    def fixture(id,label,aliases,lift):
        return Piece(id,label,'bathroom','Bath','soft white and brushed steel',
                     aliases,'bathroom|powder room',lift)
    a=fixture('wall_wc','Wall-hung toilet','WC|wall mounted commode|floating toilet',.12)
    a.box('porcelain',0,.082,.155,.337,.164,.276,.052)
    a.lathe('porcelain',0,.267,[(0,.096,.142),(.02,.118,.181),(.115,.156,.226),(.23,.181,.263),
                               (.277,.18,.263),(.288,.17,.255),(.282,.14,.196),(.151,.102,.13)],power=.78)
    a.lathe('porcelain',0,.27,[(.292,.17,.252),(.31,.18,.26),(.326,.171,.25)],power=.78)
    for x in [-.10,.10]:
        a.rod('steel',(x,.062,.274),(x,.062,.297),.018)
    yield a

    a=fixture('medicine_cabinet','Mirrored medicine cabinet','mirror cabinet|mirror storage|vanity mirror',1.14)
    a.box('oak',0,.065,.36,.6,.13,.72,.012)
    a.box('mirror',.063,.14,.36,.46,.02,.70,.009)
    for z in [.016,.245,.472,.704]:
        a.box('stone',-.234,.138,z,.124,.024,.022)
    a.box('brass',-.143,.154,.36,.01,.012,.14)
    yield a

    a=fixture('towel_rail','Towel rail','towel bar|towel holder|towel rack',.83)
    for x in [-.27,.27]:
        a.rod('steel',(x,0,.33),(x,.012,.33),.029)
        a.rod('steel',(x,.01,.33),(x,.09,.33),.012)
    a.rod('steel',(-.30,.09,.33),(.30,.09,.33),.012)
    for j in range(12):
        y=.104+.004*math.cos(j*1.7)
        a.box('linen',-.173+j*.021,y,.169,.022,.016,.338,.006)
        for z in [.026,.04]:
            a.box('stone',-.173+j*.021,y+.008,z,.022,.002,.006,.0005)
    a.box('linen',-.058,.092,.336,.251,.038,.023,.01)
    yield a

    a=fixture('health_faucet','Handheld health faucet','bidet shower|jet spray|hygiene shower',.19)
    for x,z in [(-.070,.44),(.070,.549)]:
        a.rod('steel',(x,0,z),(x,.012,z),.026)
        a.rod('steel',(x,.012,z),(x,.079,z),.013)
    pts=[(-.07*math.cos(t),.079+.022*math.sin(t),.44-.44*math.sin(t)) for t in (i*math.pi/32 for i in range(33))]
    for p,q in zip(pts,pts[1:]):
        a.rod('steel',p,q,.007,n=10)
    a.rod('steel',(.07,.079,.44),(.07,.079,.608),.016)
    a.rod('steel',(.07,.079,.608),(.07,.127,.592),.023)
    a.rod('glass',(.07,.127,.592),(.07,.131,.591),.018)
    a.rod('glass',(.07,.094,.587),(.07,.109,.533),.006)
    yield a

    a=fixture('geyser','Compact water heater','geyser|hot water tank|water boiler',1.67)
    a.box('steel',0,.039,.30,.247,.078,.288)
    a.lathe('porcelain',0,.194,[(.062,.115,.115),(.08,.16,.16),(.135,.18,.18),(.51,.18,.18),
                              (.543,.164,.164),(.553,.109,.109)])
    a.rod('glass',(0,.359,.205),(0,.376,.205),.063,n=32)
    a.rod('steel',(0,.373,.205),(0,.392,.205),.037,n=32)
    for x,m in [(-.051,'linen'),(.051,'water')]:
        a.rod('steel',(x,.19,0),(x,.19,.067),.014)
        a.rod(m,(x,.19,.019),(x,.19,.033),.019)
    yield a

def utility():
    def unit(id,label,category,aliases,rooms,lift=0):
        return Piece(id,label,category,'Archive','oak and warm ivory',aliases,rooms,lift)

    a=unit('sliding_wardrobe','Sliding wardrobe · 120 cm','storage','closet|sliding door cupboard','bedroom')
    a.box('oak',0,.265,1.05,1.2,.53,2.1,.008)
    for s in [-1,1]:
        y=.548+s*.012
        a.box('stone' if s==1 else 'oak',.279*s,y,1.05,.602,.023,2.0)
        if s==-1:
            for j in range(24):
                a.box('oak',-.565+j*.0245,y+.014,1.05,.018,.009,1.987)
        a.box('brass',.505*s,y+.024,1.05,.018,.022,.48)
        a.box('plinth',0,.555,1.05+s*1.012,1.17,.056,.014)
    yield a

    a=unit('tv_console','Floating TV console · 135 cm','storage','TV unit|media console|TV cabinet','living room|bedroom',.28)
    a.box('walnut',0,.16,.15,1.35,.32,.3,.007)
    for s in [-1,1]:
        a.box('oak',s*.453,.332,.15,.428,.024,.267)
        for j in range(17):
            a.box('oak',s*.453+(j-8)*.025,.347,.15,.018,.006,.256,.002)
        a.box('brass',s*.453,.348,.257,.169,.01,.011)
    a.box('glass',0,.321,.15,.46,.003,.263)
    a.box('walnut',0,.335,.152,.46,.03,.017)
    yield a

    a=unit('fold_desk','Fold-down desk · 90 cm','tables','folding desk|wall desk|study table','bedroom|office',.44)
    a.box('oak',0,.021,.423,.90,.042,.804)
    a.box('oak',0,.245,.302,.90,.49,.033,.008)
    for s in [-1,1]:
        x=s*.367
        a.rod('plinth',(x,.045,.015),(x,.403,.287),.015,n=8)
        a.rod('brass',(x-.05,.05,.303),(x+.05,.05,.303),.017)
    for z in [.56,.784]:
        a.box('stone',0,.081,z,.89,.16,.02)
        a.box('brass',0,.157,z+.019,.88,.007,.027)
    yield a

    a=Piece('drying_rack','Balcony drying rack','storage','AlignJustify','stainless steel',
            'clothes drying rack|laundry airer','utility|balcony|laundry',1.32)
    for x in [-.456,.456]:
        a.box('steel',x,.009,.134,.038,.018,.268)
        a.rod('steel',(x,.012,.015),(x,.382,.236),.013)
        a.box('steel',x,.238,.232,.024,.476,.037)
    for i in range(8):
        a.rod('steel',(-.46,.043+i*.059,.25),(.46,.043+i*.059,.25),.008)
    yield a

    a=Piece('utility_sink','Utility sink','kitchen','Droplets','brushed steel and sage',
            'laundry sink|wash basin|service sink','utility|balcony|laundry|kitchen')
    cabinet(a,.60,.844,.52)
    for x in [-.148,.148]:
        shaker(a,x,.48,.467,.287,.718)
    a.box('steel',0,.26,.856,.60,.52,.03,.01)
    a.box('plinth',0,.282,.872,.507,.356,.007)
    a.box('indigo',0,.282,.877,.481,.329,.005)
    a.rod('steel',(0,.282,.878),(0,.282,.882),.033)
    for p,q in [((0,.055,.87),(0,.055,1.127)),((0,.055,1.127),(0,.243,1.127)),
                ((0,.243,1.127),(0,.243,1.071))]:
        a.rod('steel',p,q,.015)
    a.rod('steel',(0,.055,.93),(.09,.055,.967),.01)
    yield a

    a=Piece('ro_purifier','Wall-mounted RO purifier','kitchen','Droplets','porcelain and ocean blue',
            'reverse osmosis|water filter|drinking water','utility|kitchen',1.24)
    a.box('porcelain',0,.109,.271,.38,.218,.456,.051)
    a.box('indigo',0,.202,.209,.36,.057,.237,.025)
    a.box('water',0,.229,.234,.237,.007,.108)
    for i in range(3):
        a.rod('light',((i-1)*.043,.218,.379),((i-1)*.043,.224,.379),.007)
    a.box('steel',0,.246,.12,.056,.069,.04)
    a.rod('porcelain',(0,.263,.12),(0,.263,0),.015)
    a.box('water',0,.28,.113,.024,.012,.082)
    yield a

    a=unit('puja_unit','Compact puja unit','decor','pooja|mandir|shrine|prayer cabinet','living room|prayer room')
    a.box('walnut',0,.172,.157,.60,.344,.314,.01)
    for z in [.094,.224]:
        shaker(a,0,.354,z,.564,.12,False,'oak')
    a.box('stone',0,.18,.33,.62,.36,.034)
    a.box('oak',0,.025,.72,.569,.05,.747)
    for s in [-1,1]:
        for x in [.255,.233]:
            a.rod('walnut',(s*x,.187,.343),(s*x,.187,.986),.013)
        a.rod('brass',(s*.18,.137,.813),(s*.18,.137,.985),.003)
        a.lathe('brass',s*.18,.137,[(.743,.04,.04),(.779,.026,.026),(.813,.013,.013)],20)
        a.lathe('brass',s*.126,.238,[(.347,.043,.043),(.36,.028,.028),(.435,.011,.011),(.458,.058,.058)],24)
    for r in [.2,.223,.247]:
        pts=[(r*math.cos(i*math.pi/24),.059,.69+r*math.sin(i*math.pi/24)) for i in range(25)]
        for p,q in zip(pts,pts[1:]):
            a.rod('brass',p,q,.006,n=8)
        for s in [-1,1]:
            a.rod('brass',(s*r,.059,.346),(s*r,.059,.69),.006,n=8)
    for z,w,m in [(.985,.586,'brass'),(1.016,.61,'walnut'),(1.047,.546,'oak'),(1.078,.49,'walnut')]:
        a.box(m,0,.162,z,w,.324,.031)
    yield a


def model(root):
    """Build an unlinked collection and write just that collection into a library."""
    root = Path(root)
    root.mkdir(parents=True,exist_ok=True)
    contexts = (bpy.data.collections, bpy.data.materials, bpy.data.meshes, bpy.data.objects)
    before = {o for group in contexts for o in group}
    try:
        result = {}
        group = bpy.data.collections.new('RoomSketch Compact')
        materials = {key: finish(key) for key in FINISHES}
        for pack in (kitchen,bathroom,utility):
            for item in pack():
                item.finish(group,materials,result)
        bpy.data.libraries.write(str(root/'compact.blend'),{group},compress=True)
        (root/'compact.json').write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n', encoding='utf-8')
        print('Built', len(result), 'assets')
    finally:
        bpy.data.batch_remove(ids=[o for group in contexts for o in group if o not in before])


def export(root):
    assert bpy.app.background, 'Only run export in a fresh background Blender process'
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(str(root/'compact.blend'),link=False) as (src,dest):
        dest.collections=src.collections
    scene=bpy.context.scene
    scene.collection.children.link(dest.collections[0])
    objects=list(scene.objects)
    scene.render.engine='CYCLES'
    scene.cycles.samples=5
    scene.cycles.max_bounces=3
    scene.cycles.use_denoising=True
    scene.world=bpy.data.worlds.new('Studio')
    scene.world.color=(.58,.62,.67)
    scene.render.film_transparent=True
    scene.render.resolution_percentage=100
    scene.render.resolution_x=scene.render.resolution_y=384
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    def aim(obj,target):
        obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
    for location,power,size in [((-3,4,5),420,3.8),((3,1,2.5),175,3),((0,-2,4.5),300,2.5)]:
        bpy.ops.object.light_add(type='AREA',location=location)
        light=bpy.context.object
        light.data.energy=power
        light.data.shape='DISK'
        light.data.size=size
        aim(light,(0,0,.5))
    bpy.ops.object.camera_add()
    camera=scene.camera=bpy.context.object
    camera.data.type='ORTHO'
    for obj in objects:
        obj.hide_render=True
    for obj in objects:
        key=obj['assetKey']
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active=obj
        bpy.ops.export_scene.gltf(filepath=str(root/(key+'.glb')), export_format='GLB',
                                  use_selection=True, export_animations=False, export_cameras=False)
        obj.hide_render=False
        w,d,h=obj.dimensions
        target=Vector((0,0,h*.5))
        corner=key.endswith('_corner')
        camera.location=target+Vector((4 if corner else -2.4,4.8,3.6 if corner else 2.1))
        aim(camera,target)
        bpy.context.view_layer.update()
        bounds=[camera.matrix_world.inverted() @ Vector(p) for p in obj.bound_box]
        camera.data.ortho_scale=2.15*max(max(abs(p.x),abs(p.y)) for p in bounds)
        scene.render.filepath=str(root/(key+'.png'))
        bpy.ops.render.render(write_still=True)
        obj.hide_render=True
    repo=Path(__file__).resolve().parent.parent
    models=repo/'public/models/compact'
    models.mkdir(parents=True,exist_ok=True)
    for obj in objects:
        key=obj['assetKey']
        (models/(key+'.glb')).write_bytes((root/(key+'.glb')).read_bytes())
        subprocess.run(['node','-e',"require('sharp')(process.argv[1]).webp({quality:92}).toFile(process.argv[2])",
                        str(root/(key+'.png')), str(repo/'public/previews/studio'/('Furniture-'+key+'.webp'))],
                       cwd=repo,check=True)
    (repo/'components/workspace/lib/compact.json').write_bytes((root/'compact.json').read_bytes())


if __name__=='__main__':
    import sys
    work=Path(__file__).resolve().parent.parent/'artifacts/compact-studio'
    if '--export-library' not in sys.argv:
        model(work)
    export(work)
