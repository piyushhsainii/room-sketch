// Deterministic demonstration plan and a legacy-server transport copy. No account writes.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const ops = [], spaces = [], rects = [], polygons = [], openings = [], requirements = [];
const p = (x, z) => ({ x, z });
function rect(floor, ref, label, x, z, width, depth, open = false) {
  const item = { op: 'add_room', floor_id: floor, ref, label, x, z, width, depth, wall_thickness: .18, ...(open && { wall_type: 'open' }) };
  ops.push(item); rects.push(item); spaces.push({ floor, ref, label, x, z, width, depth, vertices: [p(x,z),p(x+width,z),p(x+width,z+depth),p(x,z+depth)] });
}
function poly(floor, ref, label, points) {
  const vertices = points.map(([x,z]) => p(x,z));
  const item = { op: 'add_polygon_room', floor_id: floor, ref, label, vertices, edge_refs: points.map((_,i) => ref+'-edge-'+i), wall_thickness: .18 };
  ops.push(item); polygons.push(item);
  const xs=vertices.map(a=>a.x),zs=vertices.map(a=>a.z);
  spaces.push({floor,ref,label,vertices,x:Math.min(...xs),z:Math.min(...zs),width:Math.max(...xs)-Math.min(...xs),depth:Math.max(...zs)-Math.min(...zs)});
}
function door(floor,ref,room,wall,position,width=1.6,type='opening',variant='opening-passage',height=2.5,sill=0) {
  const item={op:'add_opening',floor_id:floor,ref,room_id:room,type,variant,wall,position,width,height,sill_height:sill};
  ops.push(item); openings.push(item);
}
function edge(floor,ref,wall,position,width=1.6,type='opening',variant='opening-passage',height=2.5,sill=0) {
  ops.push({op:'add_wall_opening',floor_id:floor,ref,wall_id:wall,edge_index:0,type,variant,position,width,height,sill_height:sill});
}
function furniture(floor,ref,asset,x,z,width,depth,rotation=0,height) {
  ops.push({op:'place_furniture',floor_id:floor,ref,asset_id:asset,x,z,width,depth,rotation,...(height?{height}:{}),
    finish_palette:{wood:'#A88C67',upholstery:'#CAD3CC',metal:'#354943'}});
}
function workroom(floor,room,x,z) {
  for(const [i,dx,dz,rotation] of [[0,1.1,1.8,90],[1,1.1,4.4,90],[2,5.9,1.8,-90],[3,5.9,4.4,-90]]) {
    furniture(floor,room+'-desk-'+i,'desk',x+dx,z+dz,1.5,.7,rotation);
    furniture(floor,room+'-chair-'+i,'desk_chair',x+(dx<3?2.9:4.1),z+dz,.5,.5,rotation);
  }
  furniture(floor,room+'-shelf','bookcase',x+3.5,z+5.4,1.7,.35,0,1.7);
  requirements.push({id:room+'-desks',kind:'catalog',item:'desk',room_id:room,floor_id:floor,quantity:4,exact:true});
}
function meeting(floor,ref,x,z) {
  furniture(floor,ref+'-table','dining_table',x+3.5,z+3,2.4,.9);
  for(const [i,dx,dz,rotation] of [[0,2.8,1.4,0],[1,4.2,1.4,0],[2,2.8,4.6,180],[3,4.2,4.6,180]])
    furniture(floor,ref+'-chair-'+i,'chair',x+dx,z+dz,.48,.48,rotation);
}
ops.push({op:'add_floor',ref:'first',label:'01 Research and Collaboration',height:3.2},
  {op:'add_floor',ref:'second',label:'02 Learning and Sky Club',height:3.0});
for(const [f,prefix] of [['ground','g'],['first','f'],['second','s']]) {
  rect(f,prefix+'-spine','Circulation Spine',7,0,4,12);
  rect(f,prefix+'-gallery',f==='ground'?'Welcome Gallery':'Open Gallery',7,12,4,4,true);
  ops.push({op:'add_wall',floor_id:f,ref:prefix+'-front',start:p(7,16),end:p(11,16),wall_thickness:.18,material_id:'paint'});
  edge(f,prefix+'-entrance',prefix+'-front',2,2.4,'door',f==='ground'?'door-sliding-double':'door-sliding-panorama');
  door(f,prefix+'-gallery-link',prefix+'-spine','south',2,3.2);
}
poly('ground','g-studio','Quiet Studio',[[0,1],[1,0],[7,0],[7,6],[0,6]]);
rect('ground','g-stairs','U Stair Gallery',0,6,7,6);
rect('ground','g-library','Library',0,12,4,4);
rect('ground','g-wc','Restroom',4,12,3,4);
poly('ground','g-boardroom','Boardroom',[[11,0],[17,0],[18,1],[18,6],[11,6]]);
poly('ground','g-cafe','Cafe',[[11,6],[18,6],[18,12],[11,12]]);
poly('ground','g-lounge','Demo Lounge',[[11,12],[18,12],[18,15],[17,16],[11,16]]);
for(const [ref,side,pos,width] of [['g-studio-link','west',3,1.8],['g-stair-link','west',9,2],['g-meeting-link','east',3,1.8],['g-cafe-link','east',9,2.4]])
  door('ground',ref,'g-spine',side,pos,width);
door('ground','g-library-link','g-library','north',2,1.6);
door('ground','g-wc-link','g-wc','east',2,1.2,'door','door-pocket');
edge('ground','g-lounge-link','g-lounge-edge-4',2,2.2);
rect('first','f-research','Research Studio',0,0,7,6);
rect('first','f-stairs','U Arrival Gallery',0,6,7,6);
poly('first','f-focus','Focus Suite',[[0,12],[7,12],[7,16],[3,16],[3,14.5],[0,14.5]]);
poly('first','f-team','Team Studio',[[11,0],[17,0],[18,1],[18,6],[11,6]]);
rect('first','f-lstairs','L Stair Gallery',11,6,7,6);
poly('first','f-lab','Project Lab',[[11,12],[18,12],[18,15],[17,16],[11,16]]);
rect('second','s-strategy','Strategy Room',0,0,7,6);
poly('second','s-innovation','Innovation Lounge',[[0,6],[7,6],[7,12],[0,12]]);
poly('second','s-reading','Reading Nook',[[0,12],[7,12],[7,16],[3,16],[3,14.5],[0,14.5]]);
rect('second','s-training','Training Room',11,0,7,6);
rect('second','s-landing','L Arrival Gallery',11,6,7,6);
poly('second','s-kitchen','Sky Kitchen',[[11,12],[18,12],[18,15],[17,16],[11,16]]);
for(const [f,prefix] of [['first','f'],['second','s']]) {
  for(const [side,pos,label]of [['west',3,'northwest'],['west',9,'west-gallery'],['east',3,'northeast'],['east',9,'east-gallery']])
    door(f,prefix+'-'+label+'-link',prefix+'-spine',side,pos,1.8);
  edge(f,prefix+'-southwest-link',prefix+(f==='first'?'-focus':'-reading')+'-edge-1',2,1.8);
  edge(f,prefix+'-southeast-link',prefix+(f==='first'?'-lab':'-kitchen')+'-edge-4',2,2.2);
}
ops.push({op:'add_stair',floor_id:'ground',destination_floor_id:'first',ref:'main-u-stair',type:'stairs-u',x:1.8,z:7.2,width:2.8,depth:4,rotation:0,
  steps_1:9,steps_2:9,flight_width:1.2,material_id:'wood-oak',tread:{mode:'closed'},railing:{enabled:true,style:'glass',height:1,side:'both',color:'#46554D'}},
  {op:'add_stair',floor_id:'first',destination_floor_id:'second',ref:'upper-l-stair',type:'stairs-l',x:12.3,z:7.1,width:4,depth:4,rotation:0,
  steps_1:9,steps_2:9,flight_width:1.2,material_id:'wood-oak',tread:{mode:'closed'},railing:{enabled:true,style:'cable',height:1,side:'both',color:'#46554D'}});
workroom('ground','g-studio',0,0); workroom('first','f-research',0,0); workroom('first','f-team',11,0);
meeting('ground','g-boardroom',11,0); meeting('second','s-strategy',0,0); meeting('second','s-training',11,0);
for(const [f,ref,x,z] of [['ground','g-lounge',11,12],['second','s-innovation',0,6]]) {
  furniture(f,ref+'-sofa','sofa',x+3.4,z+2.9,2.3,.9,180);
  furniture(f,ref+'-coffee','coffee_table',x+3.4,z+1.1,1.2,.55);
  furniture(f,ref+'-armchair','single_sofa',x+5.5,z+1.2,.8,.8,90);
}
for(const [f,ref,x,z] of [['ground','g-cafe',11,6],['second','s-kitchen',11,12]]) {
  furniture(f,ref+'-counter','kitchen_cabinet_base',x+3.5,z+.7,3,.6);
  furniture(f,ref+'-sink','kitchen_sink',x+5.6,z+.7,.8,.6);
  furniture(f,ref+'-fridge','kitchen_fridge',x+6.2,z+2.1,.7,.7);
  furniture(f,ref+'-table','dining_table',x+3,z+2.65,1.6,.75);
  furniture(f,ref+'-seat-a','chair',x+1.3,z+2.65,.45,.45,-90);
  furniture(f,ref+'-seat-b','chair',x+4.7,z+2.65,.45,.45,90);
}
furniture('ground','g-library-bookcase','bookcase',.7,14,2.5,.35,90,1.8);
furniture('ground','g-library-bench','bench',2.5,15.2,1.4,.45,180);
furniture('ground','g-wc-toilet','toilet',5,12.75,.45,.6);
furniture('ground','g-wc-basin','kitchen_sink',5.2,15.25,.7,.5,180);
for(const [f,ref,x,z] of [['first','f-focus',0,12],['second','s-reading',0,12]]) {
  furniture(f,ref+'-shelf','bookcase',1.2,z+.7,1.6,.35,0,1.6);
  furniture(f,ref+'-bench','bench',4.6,z+3.1,1.6,.5,180);
}
furniture('first','f-lab-workbench','work_surface',14.5,13,2.7,.8);
furniture('first','f-lab-shelving','open_shelving',16.9,14.4,1.4,.4,90,1.8);
for(const space of spaces) {
  const wet=/Cafe|Kitchen|Restroom/.test(space.label), gallery=/Gallery|Spine/.test(space.label);
  for(const [domain,material]of [['floor',wet?'tile-ceramic':gallery?'concrete-polished':'wood-oak'],['wall','paint'],['exterior','concrete-smooth']])
    ops.push({op:'set_room_material',floor_id:space.floor,room_id:space.ref,domain,material_id:material});
  ops.push({op:'add_light',floor_id:space.floor,ref:space.ref+'-ambient',type:'ceiling_recessed',anchor:{kind:'point',x:space.x+space.width/2,z:space.z+space.depth/2},height:space.floor==='ground'?2.55:2.9,color:'#FFF1D8',intensity:1.2});
}
for(const [f,prefix]of[['ground','g'],['first','f'],['second','s']]) {
  for(const [room,wall,position,width]of[[prefix+'-spine','north',2,2],
    ...(f==='ground'?[[prefix+'-stairs','west',3,2]]:f==='first'?[[prefix+'-research','north',3.5,3],[prefix+'-lstairs','east',3,2]]:[[prefix+'-strategy','north',3.5,3],[prefix+'-training','north',3.5,3],[prefix+'-landing','east',3,2]])])
    door(f,prefix+'-window-'+room+'-'+wall,room,wall,position,width,'window','window-picture',1.3,1.1);
  const leftPoly=f==='ground'?'g-studio':f==='second'?'s-innovation':null;
  if(leftPoly)edge(f,prefix+'-west-glazing',leftPoly+'-edge-'+(f==='ground'?4:3),2.5,2.4,'window','window-picture',1.3,1.1);
  const rightPoly=f==='ground'?'g-boardroom':f==='first'?'f-team':null;
  if(rightPoly)edge(f,prefix+'-east-glazing',rightPoly+'-edge-2',2.5,2.3,'window','window-picture',1.3,1.1);
  ops.push({op:'set_scene_lighting',floor_id:f,ambient_intensity:.65,sun_enabled:true,sun_hour:15});
  ops.push({op:'place_outdoor',floor_id:f,ref:prefix+'-terrace',type:'terrace',x:9,z:17.5,width:4,depth:3,color:'#C8C5B8'});
  for(const [suffix,x,z,w,rotation]of[['front',9,19,4,0],['left',7,17.5,3,90],['right',11,17.5,3,90]])
    ops.push({op:'place_outdoor',floor_id:f,ref:prefix+'-railing-'+suffix,type:'outdoor_railing',x,z,width:w,depth:.1,rotation,color:'#71877B'});
  ops.push({op:'place_outdoor',floor_id:f,ref:prefix+'-planter',type:'planter',x:10.4,z:18.2,width:.6,depth:.6,color:'#7F8C79'});
}
ops.push({op:'set_roof',floor_id:'second',roof:{type:'flat',visible:true,material:'concrete-smooth',color:'#D9D8CC',thickness:.2,parapet:.25,
  sections:[{id:'north-roof',floorId:'second',type:'flat',x:0,z:0,width:18,depth:12,thickness:.2,parapet:.25},
  {id:'west-roof',floorId:'second',type:'flat',x:0,z:12,width:7,depth:4,thickness:.2},
  {id:'east-roof',floorId:'second',type:'flat',x:11,z:12,width:7,depth:4,thickness:.2},
  {id:'gallery-canopy',floorId:'second',type:'flat',x:7,z:12,width:4,depth:4,thickness:.15}]}});
for(const [f,n]of[['ground',9],['first',8],['second',8]]) requirements.push({id:f+'-room-count',kind:'room_count',item:f+' space count',floor_id:f,quantity:n,exact:true});
for(const [f,a,b]of[['ground','g-spine','g-studio'],['ground','g-gallery','g-lounge'],['first','f-spine','f-team'],['first','f-gallery','f-focus'],['second','s-spine','s-training'],['second','s-gallery','s-kitchen']])
  requirements.push({id:a+'-to-'+b,kind:'connection',item:'Direct connection '+a+' to '+b,floor_id:f,room_id:a,target_room_id:b});
requirements.push({id:'u-heading',kind:'stair_direction',item:'U stair uphill heading',floor_id:'ground',room_id:'g-stairs',rotation:0,quantity:1},
  {id:'l-heading',kind:'stair_direction',item:'L stair uphill heading',floor_id:'first',room_id:'f-lstairs',rotation:0,quantity:1});
const routes=[
  {label:'Entry to quiet studio',floor_id:'ground',from:p(9,14),to:p(3.5,3),clearance:.9},
  {label:'Entry to U stair approach',floor_id:'ground',from:p(9,14),to:p(2.5,6.6),clearance:.8},
  {label:'U arrival to project lab',floor_id:'first',from:p(3.9,6.7),to:p(14.5,14.5),clearance:.8},
  {label:'Research spine to L stair',floor_id:'first',from:p(9,9),to:p(12.9,6.65),clearance:.8},
  {label:'L arrival to training room',floor_id:'second',from:p(16.75,10.5),to:p(12.2,3),clearance:.8},
  {label:'Sky gallery to kitchen',floor_id:'second',from:p(9,14),to:p(12,13.1),clearance:.9},
];
const batches = a => Array.from({length:Math.ceil(a.length/95)},(_,i)=>a.slice(i*95,(i+1)*95));
const brief={brief:'Atrium Works is a three-storey private demonstration of shared rectangular/polygon passages, partial and reversed edges, open gallery zones, U and L stairs, generous circulation, furnished studios, meeting rooms, cafe, restroom, balconies, and roof sections. This is a synthetic measured regression plan, not a reconstruction of the earlier photo. Every occupied room must be reachable. Stair treads, arrows and landing access must agree. Live older-server copy uses explicit compatibility openings; local master exercises one-source opening projection.',building_type:'office',style:'Warm modern workplace',outdoor:true};
const build={design_brief:brief,batches:batches(ops),requested_requirements:requirements,requested_routes:routes,auto_repair:true};
const output=path.join(root,'examples');fs.mkdirSync(output,{recursive:true});
fs.writeFileSync(path.join(output,'verification-campus.build.json'),JSON.stringify(build,null,2));
fs.writeFileSync(path.join(output,'verification-campus.spec.json'),JSON.stringify({name:'Atrium Works — Verification Campus',spaces,routes,requirements},null,2));
// The hosted pre-repair contract needs explicit cuts on both representations of shared walls.
// These are passage cuts, never extra door leaves. The master above keeps single-source cuts.
const legacy = ops.map(({wall_type,...op})=>({...op}));
const hosts=[];
for(const r of rects) for(const [side,a,b]of [
  ['north',p(r.x,r.z),p(r.x+r.width,r.z)],['south',p(r.x,r.z+r.depth),p(r.x+r.width,r.z+r.depth)],
  ['west',p(r.x,r.z),p(r.x,r.z+r.depth)],['east',p(r.x+r.width,r.z),p(r.x+r.width,r.z+r.depth)]])
  hosts.push({floor:r.floor_id,room:r.ref,side,a,b});
for(const r of polygons)r.vertices.forEach((a,i)=>hosts.push({floor:r.floor_id,wall:r.edge_refs[i],a,b:r.vertices[(i+1)%r.vertices.length]}));
for(const r of ops.filter(o=>o.op==='add_wall'))hosts.push({floor:r.floor_id,wall:r.ref,a:r.start,b:r.end});
for(const o of ops.filter(o=>['add_opening','add_wall_opening'].includes(o.op)&&o.type!=='window')) {
  const host=hosts.find(h=>h.floor===o.floor_id&&(o.op==='add_opening'?h.room===o.room_id&&h.side===o.wall:h.wall===o.wall_id));
  const len=Math.hypot(host.b.x-host.a.x,host.b.z-host.a.z);
  const center=p(host.a.x+(host.b.x-host.a.x)*o.position/len,host.a.z+(host.b.z-host.a.z)*o.position/len);
  for(const h of hosts.filter(h=>h!==host&&h.floor===host.floor&&Boolean(h.room)!==Boolean(host.room))) {
    const dx=h.b.x-h.a.x,dz=h.b.z-h.a.z,l=Math.hypot(dx,dz);
    if(Math.abs(dx*(host.b.z-host.a.z)-dz*(host.b.x-host.a.x))>.001)continue;
    if(Math.abs((center.x-h.a.x)*dz-(center.z-h.a.z)*dx)/l>.001)continue;
    const pos=((center.x-h.a.x)*dx+(center.z-h.a.z)*dz)/l;
    if(pos<o.width/2-.001||pos>l-o.width/2+.001)continue;
    legacy.push({op:h.room?'add_opening':'add_wall_opening',floor_id:h.floor,ref:o.ref+'-legacy-'+(h.room||h.wall),
      ...(h.room?{room_id:h.room,wall:h.side}:{wall_id:h.wall,edge_index:0}),type:'opening',variant:'opening-passage',position:pos,width:o.width,height:o.height,sill_height:0});
  }
}
const floors=legacy.filter(o=>o.op==='add_floor'),outdoors=legacy.filter(o=>o.op==='place_outdoor');
const legacyOps=[...floors,...outdoors,...legacy.filter(o=>!['add_floor','place_outdoor'].includes(o.op))];
const compatibility={...build,batches:batches(legacyOps),requested_requirements:requirements.filter(r=>r.kind==='catalog').map(({item,room_id,floor_id,quantity})=>({item,room_id,floor_id,quantity}))};
fs.writeFileSync(path.join(output,'verification-campus.compatibility.json'),JSON.stringify(compatibility,null,2));
console.log(JSON.stringify({operations:ops.length,batches:build.batches.length,spaces:spaces.length,requirements:requirements.length}));



