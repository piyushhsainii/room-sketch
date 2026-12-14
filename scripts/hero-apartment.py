"""Build the RoomSketch hero from the editor's GLBs, in a separate background process.
blender -b --factory-startup -P scripts/hero-apartment.py -- model plan
Pass 'draft' for quick PNG previews. Full renders go to public/landing/apartment.
"""
import json
import math
import random
import sys
from pathlib import Path
import bpy
from mathutils import Matrix, Vector

if not bpy.app.background:
    raise RuntimeError("Run in a new Blender background process")

root = Path(__file__).resolve().parents[1]
out = root / 'artifacts/hero-apartment'
out.mkdir(parents=True, exist_ok=True)
args = sys.argv[sys.argv.index('--') + 1:]
plan = json.loads((root / 'components/landing/apartment.json').read_text())
lib = root / 'components/workspace/lib'
catalog = {**json.loads((lib/'studio.json').read_text()), **json.loads((lib/'sofas.json').read_text())}
W, D, X, B = (plan[k] for k in ('width', 'depth', 'partition', 'bedroomDepth'))
H = 2.75
rng = random.Random(42)
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.render.engine = 'CYCLES'
s.cycles.samples = 3 if 'draft' in args else 12
s.cycles.use_denoising = True
s.cycles.max_bounces = 4
s.cycles.diffuse_bounces = 2
s.cycles.sample_clamp_indirect = 3
s.render.resolution_x, s.render.resolution_y = 1440, 1188
s.render.resolution_percentage = 50 if 'draft' in args else 100
s.render.film_transparent = True
s.render.image_settings.file_format = 'PNG' if 'draft' in args else 'WEBP'
s.render.image_settings.quality = 93
s.render.image_settings.color_mode = 'RGBA'
s.world = bpy.data.worlds.new("Sky")
s.world.use_nodes = True
sky = next(n for n in s.world.node_tree.nodes if n.type == 'BACKGROUND')
sky.inputs[0].default_value = (.78,.88,1,1)
s.view_settings.view_transform = 'AgX'
s.view_settings.look = 'AgX - Medium High Contrast'
groups = {}
for key in ('Shell','Cutaway','Overhead','Furniture','Upper cabinets','Day','Night'):
    c = bpy.data.collections.new(key)
    s.collection.children.link(c)
    groups[key] = c
layer = 'Shell'


def material(name, rgb, rough=.65, metal=0, glow=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (*rgb,1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if glow:
        p.inputs['Emission Color'].default_value = (*rgb,1)
        p.inputs['Emission Strength'].default_value = glow
    m.diffuse_color = (*rgb,1)
    return m


def place(o, name, x, z, y, m=None, bevel=0):
    o.name = name
    for c in list(o.users_collection):
        c.objects.unlink(o)
    groups[layer].objects.link(o)
    o.location = (x,-z,y)
    if m:
        o.data.materials.append(m)
    if bevel:
        mod = o.modifiers.new('Soft edge','BEVEL')
        mod.segments = 3
        mod.width = bevel
        mod.harden_normals = True
    return o


def box(name,x,z,y,w,d,h,m,b=.006):
    # All elevations are measured from the finished floor to the object's bottom.
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(i*w/2,j*d/2,k*h/2) for i in (-1,1) for j in (-1,1) for k in (-1,1)],[],
        [(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)])
    return place(bpy.data.objects.new(name,mesh),name,x,z,y+h/2,m,b)


def cylinder(name,x,z,y,r,h,m,b=.005):
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=r,depth=h)
    return place(bpy.context.object,name,x,z,y+h/2,m,b)


def light(name,x,z,y,power,color,size,target=None):
    data = bpy.data.lights.new(name, 'AREA' if target else 'POINT')
    data.energy = power
    data.color = color
    o = place(bpy.data.objects.new(name,data),name,x,z,y)
    if target:
        data.size = size
        o.rotation_euler = (Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
    else:
        data.shadow_soft_size = size
    return o


white = material('Limewash',(.91,.89,.83))
porcelain = material('Porcelain',(.92,.93,.91),.22)
stone = material('Travertine',(.70,.66,.56),.44)
ink = material('Graphite',(.026,.035,.05),.34)
cap = material('Section cut',(.075,.093,.117))
oak = material('White oak',(.56,.355,.19))
walnut = material('Walnut',(.24,.115,.052))
nickel = material('Steel',(.39,.41,.43),.22,.68)
navy = material('Navy',(.045,.097,.17))
sage = material('Sage',(.26,.35,.31))
brass = material('Brass',(.63,.39,.14),.32,.64)
linen = material('Woven linen',(.74,.665,.54))
tile = material('Slate',(.35,.425,.44))
tub = material('Water',(.24,.52,.58),.14)
box('Foundation',W/2,D/2,-.24,W+.2,D+.2,.22,white,.018)
box('Subfloor',W/2,D/2,-.022,W+.18,D+.18,.019,walnut,0)
planks = [material('Oak plank',(.62*t,.422*t,.247*t)) for t in (.86,.92,.98,1,1.07,1.13)]
for i in range(34):
    z = i*.2+.1
    end = X if z>B else W
    x = 0
    while x < end-.001:
        length = min(end-x, rng.uniform(.36,2) if x == 0 else 2.15)
        box('Plank',x+length/2,z,-.015,length-.003,.197,.015,rng.choice(planks),.001)
        x += length
for i in range(7):
    for j in range(4):
        box('Bath tile',X+(i+.5)*(W-X)/7,B+(j+.5)*(D-B)/4,-.014,(W-X)/7-.007,(D-B)/4-.007,.014,tile,.002)


def wall(axis,x,z,length,height,m=white,t=.16,y=0,name='Wall'):
    if axis == 'x':
        return box(name,x+length/2,z,y,length,t,height,m)
    return box(name,x,z+length/2,y,t,length,height,m)


def perimeter(side,length,axis,x,z):
    back = side in ('north','west')
    height = H if layer == 'Cutaway' and back else (.33 if layer == 'Cutaway' else .17)
    def section(start,end,y,h,m=white,t=.16,name='Wall'):
        wall(axis,x+(start if axis=='x' else 0),z+(start if axis=='z' else 0),end-start,h,m,t,y,name)
    # Horizontal walls own the corners so their top faces don't overlap.
    pos = -.08 if axis == 'x' else .08
    openings = [(c,w,'window') for c,w in plan['windows'][side]]
    if side=='south':
        openings.append((plan['entry'],.96,'door'))
    for c,w,kind in sorted(openings)+[(length-pos,0,'end')]:
        a,e = c-w/2,c+w/2
        section(pos,a,0,height)
        if height!=H:
            section(pos,a,height,.018,cap)
        if kind=='window':
            sill = .46 if side!='north' else 1.07
            if height==H:
                section(a,e,0,sill)
                section(a,e,2.46,H-2.46)
                section(a,e,sill-.05,.05,stone,.26)
                section(a,e,sill,.044,ink,.09)
                section(a,e,2.41,.05,ink,.09)
                section(a,e,2,.032,ink,.08)
                count = 4 if w>2.4 else 3
                for j in range(count+1):
                    u = a+j*(w-.04)/count
                    section(u,u+.04,sill,2.46-sill,ink,.08)
            else:
                section(a,e,0,.065,stone)
                section(a,e,.065,.03,ink,.048)
                for u in [a,e-.04,c]:
                    section(u,u+.04,.06,.045,ink,.16)
        pos=e


for layer in ['Cutaway','Overhead']:
    perimeter('north',W,'x',0,0)
    perimeter('west',D,'z',0,0)
    perimeter('south',W,'x',0,D)
    perimeter('east',D,'z',W,0)
    low = .18 if layer=='Overhead' else 1.02
    for a,e in [(.08,plan['bedroomDoor']-.45),(plan['bedroomDoor']+.45,plan['bathroomDoor']-.43),(plan['bathroomDoor']+.43,D-.08)]:
        h = H if a==.08 and layer=='Cutaway' else low
        wall('z',X,a,e-a,h)
        wall('z',X,a,e-a,.02,cap,y=h)
    wall('x',X+.08,B,W-X-.16,low)
    wall('x',X+.08,B,W-X-.16,.02,cap,y=low)
    if layer=='Cutaway':
        for z,span in [(plan['bedroomDoor'],.9),(plan['bathroomDoor'],.86)]:
            box('Open door',X+span/2,z-span/2,.012,span,.045,.88,oak)
            box('Door trim',X+span/2,z-span/2,.89,span,.052,.022,walnut)
        # Soft linen curtains and recessed glazing.
        for z in (3.56,6.02):
            for i in range(7):
                cylinder('Curtain fold',.16+(i%2)*.05,z+(i-3)*.053,.05,.045,2.52,white)
        for x in [7.62,8.34]:
            box('Picture frame',x,.12,1.4,.6,.045,.83,walnut)
            box('Mount',x,.148,1.44,.54,.018,.75,white)
            box('Print',x,.162,1.50,.43,.014,.62,sage if x<8 else navy)
            o = cylinder('Sun',x,.174,1.84,.126,.012,linen)
            o.rotation_euler.x = math.pi/2

layer = 'Furniture'
for x,z,w,d in [(2.1,4.8,2.92,2.89),(7.97,1.99,2.84,2.62)]:
    box('Rug binding',x,z,.001,w,d,.012,walnut)
    box('Wool rug',x,z,.013,w-.04,d-.04,.012,linen)
    for side in (-1,1):
        for inset in (.09,.14,.16):
            box('Selvedge',x+side*(w/2-inset),z,.025,.013,d-.05,.002,walnut,0)
for item in plan['assets']:
    key,x,z,yaw,scale,offset = (item+[0,1,0][len(item)-3:])
    asset = catalog[key]
    path = root/'public'/asset['url'].lstrip('/')
    bpy.ops.import_scene.gltf(filepath=str(path))
    o, = [obj for obj in bpy.context.selected_objects if obj.type=='MESH']
    place(o,asset['label'],x,z,offset)
    o.matrix_world = Matrix.Translation(o.location) @ Matrix.Rotation(math.radians(yaw+180),4,'Z') @ o.matrix_world.to_3x3().to_4x4()
    o.scale *= scale
    if key=='sofa_dune':
        o.data.materials[0] = linen
    if key=='armchair_moss':
        o.data.materials[0] = navy
    if key=='studio_bed_pearl':
        for i,m in enumerate(o.data.materials):
            if m.name.startswith('Throw'):
                o.data.materials[i]=sage

for z, fabric, tilt in [(3.96,navy,.12),(5.36,sage,-.2),(5.62,navy,-.12)]:
    o = box('Scatter cushion',.64,z,.43,.24,.43,.46,fabric,.115)
    o.rotation_euler = (tilt,-.31,tilt)
box('Folded quilt',7.96,2.00,.542,1.89,.53,.065,navy,.032)
for z in [1.79,1.84,2.17,2.22]:
    box('Quilt seam',7.96,z,.607,1.84,.01,.002,linen,0)

# Kitchen joinery, quartz worktop, appliances and taps
for i in range(7):
    x = .65+i*.63
    box('Oak base',x,.42,0,.623,.63,.88,oak)
    for level in (.35,.72):
        box('Drawer pull',x,.75,level,.31,.025,.024,ink)
    if i >= 4:
        layer='Upper cabinets'
        box('Wall cabinet',x,.275,1.51,.62,.36,.82,white)
        box('Finger pull',x,.46,1.53,.45,.013,.018,walnut)
        layer='Furniture'
box('Quartz counter',2.54,.42,.88,4.42,.68,.055,porcelain)
box('Basin',1.61,.45,.937,.68,.456,.011,nickel,.005)
box('Sink well',1.61,.45,.949,.59,.376,.008,ink)
box('Induction',3.54,.43,.938,.68,.51,.023,ink)
for x in (3.39,3.69):
    for z in (.31,.56):
        cylinder('Hob',x,z,.96,.10,.004,nickel,0)
        cylinder('Cooking zone',x,z,.965,.092,.004,ink,0)
box('Fridge',5.126,.45,0,.738,.7,2.13,nickel,.03)
box('Fridge handle',4.86,.825,.76,.032,.047,1.11,ink)
box('Freezer',5.126,.802,.59,.726,.02,.018,ink)

# Bath fixtures
box('Vanity',6.63,4.65,.1,1.23,.56,.73,oak)
box('Vanity top',6.63,4.65,.83,1.28,.59,.06,porcelain)
box('Basin',6.63,4.71,.89,.62,.36,.094,stone,.042)
box('Porcelain bowl',6.63,4.71,.97,.55,.29,.025,porcelain,.012)
for x,z,y in [(1.61,.21,.95),(6.63,4.46,.9)]:
    cylinder('Tap',x,z,y,.022,.275,nickel)
    box('Spout',x,z+.092,y+.24,.041,.213,.036,nickel)
box('Cistern',7.91,4.49,0,.48,.25,.77,porcelain,.06)
for r,y,h,m in [(.18,0,.39,porcelain),(.22,.38,.08,porcelain),(.14,.46,.01,stone)]:
    o=cylinder('WC',7.91,4.84,y,r,h,m)
    o.scale.y=1.44
box('Bath',9.03,5.55,0,.88,1.87,.54,porcelain,.12)
box('Rim',9.03,5.55,.54,.74,1.72,.045,stone,.022)
box('Water',9.03,5.55,.586,.68,1.64,.012,tub)
cylinder('Bath mixer',9.03,4.71,.6,.062,.12,nickel)
box('Bath mat',8.12,5.82,0,.65,1.06,.02,linen)
# Lamp emission switches with the night collection.
layer='Day'
sun = bpy.data.lights.new('Morning sun','SUN')
sun.energy = 1.45
sun.angle = .094
sun.color = (1,.88,.72)
place(bpy.data.objects.new('Morning sun',sun),'Morning sun',0,0,6).rotation_euler = Vector((1,.57,-1.4)).to_track_quat('-Z','Y').to_euler()
light('Sunlight',-2,-6,8,1600,(1,.87,.72),3,(4,-2,0))
light('Skylight',9,-3,8,750,(1,.99,.94),6,(5,-3,0))
layer='Night'
glass = material('Midnight glazing',(.026,.061,.15),.25,glow=.6)
for side in ('north','west'):
    for c,w in plan['windows'][side]:
        sill = 1.07 if side=='north' else .46
        if side=='north':
            box('Night sky',c,-.06,sill,w,.01,2.46-sill,glass,0)
        else:
            box('Night sky',-.06,c,sill,.01,w,2.46-sill,glass,0)
light('Blue hour',5,-4,8,460,(.38,.54,1),6,(5,-3,0))
for x,z,y,p in [(.54,3.21,1.5,86),(6.65,.56,1.12,48),(9.29,.56,1.12,48),(2.4,2.1,2.34,105),(7.25,5.11,2.1,83),(3.73,5.21,1.92,54)]:
    light('Warm pool',x,z,y,p,(1,.56,.24),.48)
light('Worktop',2.8,-1.0,1.55,49,(1,.64,.38),2.8,(2.8,-.3,.86))

layer='Shell'
cam = bpy.data.cameras.new('Apartment')
s.camera = place(bpy.data.objects.new('Apartment',cam),'Camera',0,0,0)
cam.type='ORTHO'
bpy.context.preferences.filepaths.save_version = 0
for view in ('model','plan'):
    flat = view=='plan'
    if view not in args:
        continue
    cam.ortho_scale = 12.25 if flat else 13.95
    s.camera.rotation_euler = (0,0,0) if flat else (math.radians(51),0,math.radians(36))
    s.camera.location = Vector((W/2,-D/2,0 if flat else 1.16))+s.camera.rotation_euler.to_matrix() @ Vector((0,0,20))
    for night in (False,True):
        for empty in (False,True):
            name = view+('-night' if night else '-day')+('-empty' if empty else '')
            if 'draft' in args and (night or empty):
                continue
            sky.inputs[1].default_value=.12 if night else .68
            for key,hidden in {'Furniture':empty, 'Upper cabinets':empty or flat, 'Day':night,'Night':not night,'Overhead':not flat,'Cutaway':flat}.items():
                groups[key].hide_render = hidden
                groups[key].hide_viewport = hidden
            for o in groups['Night'].objects:
                if o.type == 'MESH':
                    o.hide_render = flat
                    o.hide_viewport = flat
            s.render.filepath=str(out/(name+'.png') if 'draft' in args else root/'public/landing/apartment'/(name+'.webp'))
            if not flat and not night and not empty:
                bpy.ops.wm.save_as_mainfile(filepath=str(out/'RoomSketch Apartment.blend'))
            bpy.ops.render.render(write_still=True)
