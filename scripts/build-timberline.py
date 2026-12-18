"""Author Timberline Coffee models, source .blend, manifest and catalog preview renders.
Run this script with Blender 5.x in a new background process with factory settings.
Measures are metres. Blender +Y / glTF -Z is the customer-facing direction.
Uses the same bmesh geometry primitives as the shipped compact-home assets.
"""
from pathlib import Path
import math, json, runpy, sys, random
import bpy, bmesh, numpy as np
from mathutils import Vector, Matrix
ROOT=Path(__file__).resolve().parents[1]
b=runpy.run_path(str(ROOT/'scripts/build-compact-homes.py'))
Piece,linear=b['Piece'],b['linear']
MATS={
'oak wood':('bb8b58',.54,.0),'smoked oak wood':('654532',.53,0),'teak wood':('986a46',.63,0),'honey teak wood':('a3744c',.62,0),'dark teak wood':('89603f',.65,0),
'upholstery':('842d34',.43,0),'upholstery welt':('622d32',.56,0),'antique brass':('b99662',.36,.74),
'graphite steel':('353432',.48,.54),'steel':('abb0ae',.26,.8),'warm ivory enamel':('d4c6ae',.28,.35),
'cream canvas':('ddd0b4',.88,0),'ecru canvas':('eee2c8',.86,0),'rib shadow':('8e7765',.77,0),
'pastry crust':('b96930',.64,0),'egg wash':('dd9950',.46,0),'glass':('d3ece9',.16,0),
'glazed ceramic':('eee4cf',.23,0),'chalk':('302e2a',.84,0),'leaf':('576542',.72,0),
'leaf light':('73815a',.68,0),'stoneware':('aa654b',.84,0),'soil':('3b2d26',.95,0),'diffuser':('f1d59b',.59,0)}
class CafePiece(Piece):
 def box(self,m,x,y,z,w,d,h,r=.003):
  # Flat-milled stock only needs one chamfer; upholstery keeps a soft multisegment edge.
  if r and ('wood' in m or m in ('antique brass','steel','graphite steel')) and min(w,d,h)<.09:
   bm=bmesh.new();bmesh.ops.create_cube(bm,size=1);bm.transform(Matrix.Diagonal((w,d,h,1)))
   bmesh.ops.bevel(bm,geom=list(bm.edges),offset=min(r,min(w,d,h)*.42),segments=1,affect='EDGES',clamp_overlap=True)
   self.part(bm,m,Matrix.Translation((x,y,z)))
  else:super().box(m,x,y,z,w,d,h,r)
def floorpie(id,label,cat,finish,aliases,lift=0):
 a=CafePiece(id,label,cat,{'seating':'Armchair','tables':'Table','kitchen':'Archive','decor':'Flower2','lighting':'Lamp'}[cat],finish,aliases,'cafe|coffee shop|restaurant',lift)
 a.id='timberline_'+id
 return a
def tiltbox(a,m,pos,size,ang,r=0):
 bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bm.transform(Matrix.Diagonal((*size,1)))
 a.part(bm,m,Matrix.Translation(pos)@Matrix.Rotation(ang,4,'X'),r)
def poly(a,m,verts,faces):
 bm=bmesh.new(); v=[bm.verts.new(p) for p in verts]
 for f in faces: bm.faces.new([v[i] for i in f])
 a.part(bm,m,Matrix.Identity(4))
def tube(a,m,p,r,n=10):
 for u,v in zip(p,p[1:]):a.rod(m,u,v,r,n=n)
def pillar(a,x,y,z0,z1,m,r):
 a.rod(m,(x,y,z0),(x,y,z1),r,n=12)
def booth():
 a=floorpie('booth','Timberline | Channel-back Banquette','seating','oxblood leather, smoked oak and antique brass','red leather booth|banquette|restaurant booth|cafe bench')
 a.box('smoked oak wood',0,-.007,.112,2.17,.61,.224,.016)
 a.box('oak wood',0,0,.262,2.30,.70,.094,.022)
 a.box('antique brass',0,.347,.251,2.26,.006,.012,0)
 for i in range(3):
  x=(i-1)*.755
  a.box('upholstery welt',x,.039,.386,.754,.611,.151,.055)
  a.box('upholstery',x,.039,.397,.750,.609,.164,.06)
 tiltbox(a,'smoked oak wood',(0,-.273,.666),(2.29,.104,.817),.07,.025)
 for i in range(12):
  x=(i-5.5)*.186
  tiltbox(a,'upholstery',(x,-.195,.753),(.188,.132,.611),.082,.052)
 for s in [-1,1]:
  a.box('oak wood',s*1.129,-.213,.688,.042,.155,.789,.015)
 return a
def bar(id,w,d,h):
 a=floorpie(id,{'bar':'Timberline | Order Counter','pickup_bar':'Timberline | Pickup Counter','prep':'Timberline | Barista Workbench'}[id],'kitchen','oiled oak, fluted timber and antique brass','service counter|coffee bar|fluted timber counter')
 a.box('smoked oak wood',0,-.015,.06,w-.12,d-.12,.12,.003)
 a.box('oak wood',0,-.025,h/2,w-.05,d-.078,h-.16,.004)
 n=round(w/.065)
 for i in range(n):
  x=((i+.5)/n-.5)*(w-.072)
  a.box('oak wood',x,d/2-.052,h*.51,(w-.072)/n*.81,.046,h-.24,.005)
 a.box('antique brass',0,d/2-.033,.134,w-.068,.015,.014,.002)
 a.box('smoked oak wood',0,0,h-.051,w,d,.022,.005)
 a.box('oak wood',0,0,h-.019,w,d,.038,.008)
 n=round(w/.75)
 for i in range(n):
  x=((i+.5)/n-.5)*(w-.08)
  a.box('smoked oak wood',x,-d/2+.025,.52,(w-.10)/n-.012,.025,h-.35,.003)
  a.box('antique brass',x,-d/2+.005,h-.24,.14,.012,.012,.002)
 return a
def pastry():
 a=floorpie('pastry','Timberline | Glass Pastry Case','kitchen','clear glass, brass, oak and ceramic','pastry display|bakery case|pastry vitrine')
 a.box('oak wood',0,0,.056,1.05,.57,.112,.009)
 for x in [-.5,.5]:
  for y in [-.262,.262]: pillar(a,x,y,.11,.565,'antique brass',.013)
 for z in [.119,.338,.568]:
  a.box('glass',0,0,z,1.019,.537,.010,.001)
  for y in [-.263,.263]:a.box('antique brass',0,y,z,1.022,.014,.011,.001)
 for x in [-.508,.508]:a.box('glass',x,0,.343,.005,.522,.446,0)
 a.box('glass',0,.267,.343,1.012,.005,.446,0)
 for k,z in enumerate([.129,.348]):
  for i in range(3):
   x=(i-1)*.302
   a.box('glazed ceramic',x,0,z,.258,.310,.012,.005)
   for j in range(5):
    xx=x+(j-2)*.038; t=abs(j-2)/2
    a.lathe('pastry crust' if j%2==0 else 'egg wash',xx,-.019+t*t*.058,
     [(z+.009,.024,.035*(1.2-.4*t)),(z+.037-.014*t,.042-.010*t,.070-.022*t),(z+.062-.027*t,.004,.01)],10)
 return a
def espresso():
 a=floorpie('espresso','Timberline | Two-group Espresso Machine','kitchen','cream enamel, stainless steel and turned walnut','espresso maker|barista machine|coffee machine')
 for x in [-.335,.335]:
  for y in [-.23,.23]:pillar(a,x,y,0,.039,'graphite steel',.031)
 a.box('steel',0,0,.079,.82,.58,.081,.021)
 a.box('warm ivory enamel',0,-.137,.258,.815,.291,.405,.032)
 for x in [-.285,-.196,-.107,-.018,.071,.16,.249]:a.box('graphite steel',x,-.284,.28,.012,.008,.189,.003)
 a.box('warm ivory enamel',0,.025,.413,.818,.516,.116,.028)
 a.box('antique brass',0,.273,.419,.766,.013,.032,.004)
 a.box('graphite steel',0,.124,.124,.718,.285,.014,.005)
 for i in range(17):a.box('steel',(i-8)*.04,.123,.136,.008,.269,.007,.001)
 for x in [-.19,.13]:
  a.lathe('steel',x,.104,[(.301,.058,.055),(.320,.064,.062),(.346,.043,.042),(.373,.046,.045)],20)
  a.rod('smoked oak wood',(x,.129,.32),(x+.072,.262,.302),.016,n=12)
  for j in range(3):
   a.rod('graphite steel',(x-.04+j*.033,.265,.449),(x-.04+j*.033,.279,.449),.01,n=12)
  a.lathe('glazed ceramic',x,.113,[(.141,.028,.028),(.197,.042,.042),(.199,.035,.035),(.15,.024,.024)],22)
 tube(a,'steel',[(.315,.195,.36),(.325,.225,.3),(.318,.248,.218)],.008)
 for y in [-.13,.11]:a.box('steel',0,y,.499,.73,.012,.018,.003)
 return a
def patio():
 a=floorpie('terrace_set','Timberline | Terrace Two-top','tables','teak and dark powder-coated steel','outdoor table with chairs|patio seating|terrace bistro set')
 # Pole passes freely through table by design; eight planks with centre opening.
 for i in range(8):
  x=(i-3.5)*.092
  if i in (3,4):
   for s in [-1,1]:a.box('teak wood',x,s*.2,.752,.088,.315,.03,.005)
  else:a.box('teak wood',x,0,.752,.088,.716,.03,.005)
 for x in [-.28,.28]:
  for y in [-.275,.275]:
   a.rod('graphite steel',(x*1.12,y*1.1,0),(x,y,.744),.018,n=12)
 for s in [-1,1]:
  cx=s*.66
  for j in range(5):a.box('teak wood',cx+(j-2)*.085,0,.447,.082,.435,.036,.006)
  for x in [-.17,.17]:
   for y in [-.180,.180]:
    a.rod('graphite steel',(cx+x*1.2,y*1.2,0),(cx+x,y,.44),.014,n=12)
  for y in [-.18,.18]:
   a.rod('graphite steel',(cx+s*.15,y,.36),(cx+s*.224,y,.85),.014,n=12)
  for k in range(3):
   a.box('teak wood',cx+s*(.196+k*.012),0,.648+k*.077,.035,.442,.06,.006)
 return a
def parasol():
 a=floorpie('parasol','Timberline | Octagonal Canvas Parasol','decor','oatmeal canvas and teak','cafe umbrella|shaded terrace|garden parasol')
 a.lathe('graphite steel',0,0,[(0,.193,.193),(.021,.201,.201),(.052,.165,.165)],32)
 pillar(a,0,0,.026,2.54,'teak wood',.021);pillar(a,0,0,1.80,1.87,'antique brass',.031)
 n=8
 for i in range(n):
  angle=i*math.tau/n; end=(i+1)*math.tau/n
  v=[(0,0,2.54)]
  for r,z in [(.59,2.42),(1.14,2.22),(1.137,2.157)]:
   for t in [angle,(angle+end)/2,end]:
    rr=r if t!=((angle+end)/2) else r*math.cos(math.pi/n)
    v.append((rr*math.cos(t),rr*math.sin(t),z-(.022 if t==(angle+end)/2 else 0)*r))
  faces=[(0,1,2),(0,2,3),(1,4,5,2),(2,5,6,3),(4,7,8,5),(5,8,9,6)]
  poly(a,'cream canvas' if i%2 else 'ecru canvas',v,faces)
  x,y=math.cos(angle),math.sin(angle)
  tube(a,'rib shadow',[(0,0,2.506),(x*.57,y*.57,2.39),(x*1.132,y*1.132,2.20)],.008)
  tube(a,'teak wood',[(0,0,1.85),(x*.58,y*.58,2.37)],.008)
 a.lathe('antique brass',0,0,[(2.54,.035,.035),(2.57,.021,.021),(2.58,.009,.009)],16)
 return a
def shaded_set():
 # Model this as one linked assembly, not two colliding boxes or a room-wide collision exemption.
 a=floorpie('shaded_set','Timberline | Shaded Terrace Two-top','tables','teak, cream canvas and dark steel','covered bistro table|outdoor seating with umbrella|shaded terrace seating|two people under a parasol')
 for part in (patio(),parasol()):
  v={p:a.bm.verts.new(p.co) for p in part.bm.verts}
  for f in part.bm.faces:
   material=part.slots[f.material_index]
   if material not in a.slots:a.slots.append(material)
   face=a.bm.faces.new([v[p] for p in f.verts]);face.material_index=a.slots.index(material);face.smooth=f.smooth
  part.bm.free()
 return a
def deck():
 a=floorpie('deck','Timberline | Slatted Terrace Deck','decor','weathered teak boards','wooden terrace|timber platform|plank deck')
 a.box('smoked oak wood',0,0,.029,6.30,3.5,.058,.003)
 for row in range(21):
  y=-1.75+(row+.5)*3.5/21; cuts=[-3.15]+[v for v in [-3.15+(row%3)*.67+k*2.11 for k in range(5)] if -3.14<v<3.14]+[3.15]
  for j,(x0,x1) in enumerate(zip(cuts,cuts[1:])):
   a.box(('teak wood','honey teak wood','teak wood','dark teak wood')[(row*3+j*5)%4],(x0+x1)/2,y,.068,x1-x0-.006,3.5/21-.006,.024,.001)
 return a
def pendant():
 a=floorpie('pendant','Timberline | Brass Café Pendant','lighting','antique brass and opal glass','pendant fixture|hanging cafe light',2.12)
 a.lathe('antique brass',0,0,[(.030,.199,.199),(.041,.205,.205),(.073,.181,.181),(.141,.125,.125),(.218,.045,.045),(.246,.03,.03)],40)
 a.lathe('diffuser',0,0,[(0,.041,.041),(.007,.125,.125),(.029,.19,.19)],32)
 pillar(a,0,0,.232,.624,'graphite steel',.004)
 a.lathe('antique brass',0,0,[(.616,.045,.045),(.629,.065,.065),(.646,.065,.065)],24)
 return a
def plaque(txt):
 a=floorpie(txt.lower(),'Timberline | '+txt.title()+' Plaque','decor','smoked oak, brass and enamel lettering','cafe '+txt.lower()+' sign|service wayfinding',1.92)
 a.box('smoked oak wood',0,0,.106,.54,.033,.212,.01)
 a.box('chalk',0,.019,.106,.516,.010,.188,.004)
 for x in [-.236,.236]:
  for z in [.036,.176]:a.rod('antique brass',(x,.022,z),(x,.027,z),.004,n=10)
 font=bpy.data.curves.new('Sign type','FONT');font.body=txt;font.size=.086;font.space_character=1.14;font.align_x='CENTER';font.align_y='CENTER';font.extrude=.0008
 ob=bpy.data.objects.new('Lettering',font);bpy.context.scene.collection.objects.link(ob)
 deps=bpy.context.evaluated_depsgraph_get()
 mesh=bpy.data.meshes.new_from_object(ob.evaluated_get(deps));bm=bmesh.new();bm.from_mesh(mesh)
 # Local text X-right/Y-up has its front toward the customer (Blender +Y).
 a.part(bm,'antique brass',Matrix.Translation((0,.026,.106))@Matrix.Rotation(math.pi,4,'Z')@Matrix.Rotation(math.pi/2,4,'X'))
 bpy.data.objects.remove(ob,do_unlink=True);bpy.data.meshes.remove(mesh);bpy.data.curves.remove(font)
 return a
def planter():
 a=floorpie('planter','Timberline | Terrace Herb Planter','decor','terracotta and herb foliage','cafe planter|outdoor herbs')
 a.lathe('stoneware',0,0,[(0,.159,.159),(.025,.166,.166),(.323,.218,.218),(.350,.231,.231),(.366,.231,.231),(.366,.205,.205),(.335,.196,.196)],28)
 a.lathe('soil',0,0,[(.332,.193,.193),(.340,.198,.198)],24)
 rng=random.Random(104)
 for i in range(16):
  t=i*2.4; x,y=.16*math.cos(t),.16*math.sin(t);h=.52+rng.random()*.12
  tube(a,'leaf',[(x*.28,y*.28,.34),(x,y,h)],.004,8)
  for j in range(4):
   v=(j+1)*.192;xx=x*(.28+.72*v);yy=y*(.28+.72*v);zz=.34+(h-.34)*v
   u=t+j*2.45;cx,sy=math.cos(u),math.sin(u);l=.072;r=.019;p=(xx,yy,zz)
   poly(a,'leaf light' if (j+i)%3 else 'leaf',[p,(xx+l*.54*cx-r*sy,yy+l*.54*sy+r*cx,zz+.035),(xx+l*cx,yy+l*sy,zz+.056),(xx+l*.54*cx+r*sy,yy+l*.54*sy-r*cx,zz+.035),(xx+l*.52*cx,yy+l*.52*sy,zz+.042)],[(0,1,4),(1,2,4),(2,3,4),(3,0,4)])
 return a

def finisher(group):
 import struct,zlib
 pngdir=ROOT/'artifacts/timberline-studio';pngdir.mkdir(parents=True,exist_ok=True)
 b['finish'].__globals__['FINISHES']=MATS
 mats={k:b['finish'](k) for k in MATS}
 for k,mat in mats.items():
  node=mat.node_tree.nodes.get('Principled BSDF')
  if k=='glass':
   node.inputs['Alpha'].default_value=.13
   node.inputs['Metallic'].default_value=.04
  if k=='diffuser':
   node.inputs['Emission Color'].default_value=(.9,.65,.28,1)
   node.inputs['Emission Strength'].default_value=.3
  # Authored, seamless original wood and hide grains. Low bandwidth at gallery scale.
  if not ('wood' in k or k=='upholstery'):continue
  n=128;x,y=np.meshgrid(np.arange(n)/n,np.arange(n)/n);tau=math.tau
  if 'wood' in k:
   w=y+.017*np.sin(tau*x)+.012*np.sin(tau*(x*2+y))
   wave=np.cos(tau*15*w)
   brightness=1.+.032*np.sin(tau*3*w)+.018*np.sin(tau*47*w)-.105*(np.maximum(0,wave)**9)
  else:
   brightness=1.+.021*np.sin(tau*(28*x+9*y))*np.sin(tau*(17*y-11*x))+.014*np.cos(tau*(36*y+4*x))
  color=np.array(list(bytes.fromhex(MATS[k][0])),dtype=float)
  rgb=np.uint8(np.clip(brightness[:,:,None]*color[None,None,:],0,255))
  def chunk(k,d):return struct.pack('!I',len(d))+k+d+struct.pack('!I',zlib.crc32(k+d)&0xffffffff)
  data=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('!2I5B',n,n,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(b'\x00'+r.tobytes() for r in rgb),9))+chunk(b'IEND',b'')
  path=pngdir/(k+'.png');path.write_bytes(data)
  image=bpy.data.images.load(str(path),check_existing=True);image.pack()
  tex=mat.node_tree.nodes.new('ShaderNodeTexImage');tex.image=image
  mat.node_tree.links.new(tex.outputs['Color'],node.inputs['Base Color'])
 return mats
def uv(ob):
 me=ob.data;layer=me.uv_layers.new(name='MetreMapped')
 for face in me.polygons:
  normal=face.normal;axis=max(range(3),key=lambda k:abs(normal[k]))
  for loop in face.loop_indices:
   v=me.vertices[me.loops[loop].vertex_index].co
   coords=(v.y,v.z) if axis==0 else (v.x,v.z) if axis==1 else (v.x,v.y)
   layer.data[loop].uv=(coords[0]/1.7,coords[1]/.34)
def main():
 assert bpy.app.background, 'Use a fresh background Blender process; never reset a working scene'
 bpy.ops.wm.read_factory_settings(use_empty=True)
 bpy.context.preferences.filepaths.save_version=0
 root=ROOT/'artifacts/timberline-studio';modelroot=ROOT/'public/models/timberline'
 for p in [root,modelroot]:p.mkdir(parents=True,exist_ok=True)
 sc=bpy.context.scene;coll=bpy.data.collections.new('Timberline Coffee | Furniture')
 sc.collection.children.link(coll);mats=finisher(coll);manifest={}
 pieces=[booth(),bar('bar',3.5,.82,1.06),bar('pickup_bar',2.7,.82,1.06),bar('prep',3.85,.66,.94),pastry(),espresso(),patio(),parasol(),deck(),pendant(),plaque('ORDER'),plaque('PICKUP'),planter(),shaded_set()]
 for a in pieces:
  a.finish(coll,mats,manifest)
  ob=coll.objects[a.id];uv(ob);ob.asset_mark();ob['generator']='RoomSketch authored in Blender';ob['front_axis']='-Z in glTF' if a.id in ('timberline_booth','timberline_bar','timberline_pickup_bar','timberline_prep','timberline_espresso','timberline_order','timberline_pickup') else 'none'
  ob.asset_data.description=a.info['label']+' in '+a.info['finish']
  bpy.ops.object.select_all(action='DESELECT');ob.select_set(True);bpy.context.view_layer.objects.active=ob
  bpy.ops.export_scene.gltf(filepath=str(modelroot/(a.id+'.glb')),export_format='GLB',use_selection=True,export_animations=False,export_extras=True)
 (ROOT/'components/workspace/lib/timberline.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8')
 editable=ROOT/'scripts/assets/timberline-coffee.blend';editable.parent.mkdir(parents=True,exist_ok=True)
 # Spread editable pieces on a contact board without moving the exported floor pivots.
 for i,a in enumerate(pieces):coll.objects[a.id].location=(4.6*(i%4),-4.2*(i//4),0)
 bpy.ops.wm.save_as_mainfile(filepath=str(editable),compress=True)
 for ob in coll.objects:ob.location=(0,0,0);ob.hide_render=True
 sc.render.engine='CYCLES';sc.cycles.samples=6;sc.cycles.use_denoising=True;sc.cycles.max_bounces=3;sc.world=bpy.data.worlds.new('Studio');sc.world.color=(.48,.48,.48)
 sc.render.film_transparent=True;sc.render.resolution_percentage=100;sc.render.resolution_x=sc.render.resolution_y=320
 def look(o,target):o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
 for pos,power,size in [((-3,4,6),510,4),((2,3,3),270,3),((1,-3,4.5),500,3)]:
  bpy.ops.object.light_add(type='AREA',location=pos);o=bpy.context.object;o.data.energy=power;o.data.size=size;look(o,(0,0,.45))
 bpy.ops.object.camera_add();cam=sc.camera=bpy.context.object;cam.data.type='ORTHO'
 sc.render.image_settings.file_format='WEBP';sc.render.image_settings.quality=89;sc.render.image_settings.color_mode='RGBA'
 for a in pieces:
  ob=coll.objects[a.id];ob.hide_render=False;t=Vector((0,0,manifest[a.id]['height']*.47))
  cam.location=t+Vector((-3.1,5.1,2.8));look(cam,t);bpy.context.view_layer.update()
  pts=[cam.matrix_world.inverted()@Vector(p) for p in ob.bound_box];cam.data.ortho_scale=2.14*max(max(abs(p.x),abs(p.y)) for p in pts)
  sc.render.filepath=str(ROOT/'public/previews/studio'/('Furniture-'+a.id+'.webp'));bpy.ops.render.render(write_still=True);ob.hide_render=True
 print('TIMBERLINE COMPLETE',len(pieces))
if __name__=='__main__':main()
