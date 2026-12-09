const fs=require('node:fs'),crypto=require('node:crypto');const layout=JSON.parse(fs.readFileSync('examples/coworking-headquarters/concept-layout.json','utf8'));
const ops=[],rooms=[],refs=new Map();const P={wood:'#C9AD83',upholstery:'#8E9B84',metal:'#343B3B'};let serial=0;
const add=o=>{ops.push(o);return o.ref};
const room=(f,ref,label,x,z,w,d,zone='work',wall='solid')=>{add({op:'add_room',floor_id:f,ref,label,x,z,width:w,depth:d,wall_thickness:.12,wall_type:wall});rooms.push({f,ref,label,x,z,w,d,zone});refs.set(ref,{x,z,w,d});};
add({op:'add_floor',ref:'upper',label:'Upper Floor — Focus & Terrace',height:2.7});
function shell(f,list){for(const r of list){const tag=f==='ground'?'g':'u';if(r.label==='Phone booths'){for(let i=0;i<3;i++)room(f,tag+'_phone'+(i+1),'Phone Booth '+(i+1),14+i,5,1,3,'service');}
else if(r.label==='Washrooms'){room(f,tag+'_wash','Washroom Lobby',21,6.5,3,1.5,'service');for(let i=0;i<2;i++)room(f,tag+'_wc'+(i+1),'WC '+(i+1),21+i*1.5,5,1.5,1.5,'service');}
else {let key=r.label.toLowerCase().replace(/[^a-z0-9]+/g,'_');room(f,tag+'_'+key,r.label,r.x,r.z,r.width,r.depth,r.zone,r.zone==='terrace'?'railing':'solid');}}}
shell('ground',layout.ground_floor);shell('upper',layout.upper_floor);
for(const r of rooms){const mat=r.zone==='work'||r.zone==='meet'||r.zone==='office'?'carpet-woven':r.zone==='terrace'?'wood-oak':'concrete-smooth';add({op:'set_room_material',floor_id:r.f,room_id:r.ref,domain:'floor',material_id:mat});add({op:'set_room_material',floor_id:r.f,room_id:r.ref,domain:'wall',material_id:'paint'});}
for(const ref of ['g_cafe_lounge','g_reception','g_training_events','u_office_03','u_office_04','u_team_studio'])add({op:'set_room_material',floor_id:ref[0]==='g'?'ground':'upper',room_id:ref,domain:'exterior',material_id:'paint'});
const opening=(f,ref,wall,pos,w,type='door',variant,height=2.35,sill=0)=>add({op:'add_opening',floor_id:f,ref:'opening_'+(++serial),room_id:ref,type,wall,position:pos,width:w,height,sill_height:sill,...(variant?{variant}:{}),...(type==='window'?{glazing:'clear'}:{})});
const door=(f,r,w,p,width=.9)=>opening(f,r,w,p,width,'door','door-swing-single');
const pass=(f,r,w,p,width=1.8)=>opening(f,r,w,p,width,'opening','opening-passage',2.5);
const win=(f,r,w,p,width,sill=.65,height=1.75)=>opening(f,r,w,p,width,'window','window-storefront',height,sill);
for(const f of ['ground','upper']){const t=f==='ground'?'g':'u';
 pass(f,t+(f==='ground'?'_open_coworking':'_quiet_coworking'),'south',f==='ground'?6:4,1.8);
 pass(f,t+'_core_access','south',1,1.8);
 pass(f,t+'_stair','south',2,3.2);
 for(let i=1;i<=3;i++)door(f,t+'_phone'+i,'south',.5,.78);
 door(f,t+'_wash','south',1.5,1);
 for(let i=1;i<=2;i++)door(f,t+'_wc'+i,'south',.75,.78);
 win(f,t+'_main_circulation','west',1,1.2,.7,1.5);win(f,t+'_main_circulation','east',1,1.2,.7,1.5);
}
pass('ground','g_meeting_access','south',1,1.8);
for(const [ref,x] of [['g_meeting_01',0],['g_meeting_02',0]]){door('ground',ref,'south',1.1,1);win('ground',ref,'south',3.9,3.5,.25,2.1);win('ground',ref,'north',3,5.2);}
pass('ground','g_cafe_lounge','north',4.4,1.8);pass('ground','g_reception','north',4,2);
opening('ground','g_reception','south',4,2.4,'door','door-swing-double-french',2.4);
opening('ground','g_training_events','north',4,1.8,'door','door-swing-double',2.35);
win('ground','g_open_coworking','north',6,10.4);win('ground','g_open_coworking','west',4,6.8);
win('ground','g_cafe_lounge','west',4,6.6);win('ground','g_cafe_lounge','south',4,6.4);
win('ground','g_reception','south',1.5,2);win('ground','g_reception','south',6.7,2);
win('ground','g_training_events','south',4,6.4);win('ground','g_training_events','east',4,6.4);
win('ground','g_meeting_02','east',1.5,2.2,.4,2.0);
door('upper','u_private_office_a','west',2.5,.9);door('upper','u_private_office_b','south',2,.9);
win('upper','u_private_office_a','west',.9,1.1,.8,1.5);win('upper','u_private_office_b','west',2.1,2.8,.8,1.5);
pass('upper','u_boardroom','south',1,1.6);
win('upper','u_quiet_coworking','north',4,6.8);win('upper','u_quiet_coworking','west',4,6.8);
win('upper','u_private_office_a','north',2,3.2);win('upper','u_boardroom','north',6,10.4);win('upper','u_boardroom','east',2.5,3.6);
pass('upper','u_office_access','north',1,1.8);
for(const ref of ['u_office_01','u_office_03']){door('upper',ref,'east',1.8,.9);win('upper',ref,'west',2,2.8);}
for(const ref of ['u_office_02','u_office_04'])door('upper',ref,'west',1.8,.9);
for(const ref of ['u_office_03','u_office_04'])win('upper',ref,'south',1.5,2.2);
opening('upper','u_team_studio','north',4,1.8,'door','door-sliding-double');
win('upper','u_team_studio','north',1.5,2.2,.25,2.1);win('upper','u_team_studio','north',6.5,2.2,.25,2.1);
win('upper','u_team_studio','south',4,6.4);
opening('upper','u_roof_terrace','north',4,2.0,'door','door-sliding-double');
opening('upper','u_team_studio','east',5.3,1.6,'door','door-sliding-double');
add({op:'add_stair',floor_id:'ground',destination_floor_id:'upper',ref:'hq_stair',type:'stairs-u',x:17.8,z:5.1,width:2.4,depth:2.8,rotation:180,steps_1:8,steps_2:8,tread:{mode:'closed'},railing:{enabled:true,side:'both',style:'glass',height:1.05,color:'#474D4B',railingWidth:.04,postSpacing:1},material_id:'wood-oak',show_center_wall:false});
const roof={type:'flat',visible:true,pitch:5,overhang:.1,thickness:.12,parapet:.2,color:'#E8E6DF',material:'concrete-smooth',sections:[{id:'upper_west_roof',floorId:'upper',type:'flat',x:0,z:0,width:8,depth:18},{id:'upper_center_roof',floorId:'upper',type:'flat',x:8,z:0,width:8,depth:18},{id:'upper_east_roof',floorId:'upper',type:'flat',x:16,z:0,width:8,depth:10}]};
add({op:'set_roof',floor_id:'upper',roof});
add({op:'set_scene_lighting',floor_id:'ground',ambient_intensity:.6,sun_enabled:true,sun_hour:11,lights_enabled:true});
const furniture=(f,ref,id,x,z,w,d,rotation=0,extra={})=>add({op:'place_furniture',floor_id:f,ref,asset_id:id,x,z,rotation,width:w,depth:d,finish_palette:P,...extra});
function taskPod(f,x,z,key){for(const dx of [-.7,.7])for(const dz of [-.36,.36]){const suffix=(dx<0?'l':'r')+(dz<0?'n':'s'),rot=dz<0?180:0;furniture(f,key+'_desk_'+suffix,'desk',x+dx,z+dz,1.4,.68,rot,{workstation:true});furniture(f,key+'_chair_'+suffix,'desk_chair',x+dx,z+(dz<0?-1.12:1.12),.52,.54,rot);}}
for(const x of [2,6,10])for(const z of [2.2,5.8])taskPod('ground',x,z,'ground_pod_'+x+'_'+z.toString().replace('.','_'));
for(const x of [2,6])for(const z of [2.2,5.8])taskPod('upper',x,z,'quiet_pod_'+x+'_'+z.toString().replace('.','_'));
for(const x of [10,14])for(const z of [12,16])taskPod('upper',x,z,'team_pod_'+x+'_'+z);
function officePair(ref,x,z,wide=false){for(const dx of [-.65,.65]){const side=dx<0?'l':'r';furniture('upper',ref+'_desk_'+side,'desk',x+dx,z,wide?1.25:1.2,.65,0,{workstation:true});furniture('upper',ref+'_chair_'+side,'desk_chair',x+dx,z+.9,.50,.52);}}
officePair('office_a',10,1.3,true);officePair('office_b',10,5.3,true);
for(const [x,z,key] of [[1.5,11.25,'office01'],[6.5,11.25,'office02'],[1.5,15.25,'office03'],[6.5,15.25,'office04']])officePair(key,x,z);
for(const [x,key] of [[15,'meeting01'],[21,'meeting02']]){furniture('ground',key+'_table','dining_table',x,1.5,2.6,.85);for(let i=0;i<3;i++){furniture('ground',key+'_chair_n'+i,'chair',x-.9+i*.9,.6,.46,.46,180);furniture('ground',key+'_chair_s'+i,'chair',x-.9+i*.9,2.4,.46,.46,0);}}
furniture('upper','boardroom_table','dining_table',18.5,2.5,7,1.4);
for(let i=0;i<5;i++){furniture('upper','board_chair_n'+i,'chair',16+i*1.2,1.25,.50,.5,180);furniture('upper','board_chair_s'+i,'chair',16+i*1.2,3.75,.50,.5,0);}
furniture('upper','board_chair_w','chair',14.45,2.5,.50,.5,90);furniture('upper','board_chair_e','chair',22.55,2.5,.50,.5,270);
for(let row=0;row<3;row++)for(let col=0;col<6;col++)furniture('ground','training_chair_'+row+'_'+col,'chair',17.2+col*1.12,13.1+row*1.15,.48,.5);
for(const f of ['ground','upper']){const t=f==='ground'?'g':'u';for(let i=0;i<3;i++){furniture(f,t+'_phone_table'+i,'work_surface',14.5+i,5.75,.7,.45);furniture(f,t+'_phone_chair'+i,'desk_chair',14.5+i,6.65,.44,.48);}
for(let i=0;i<2;i++)furniture(f,t+'_toilet'+i,'toilet',21.75+i*1.5,5.55,.4,.6,180);
furniture(f,t+'_vanity','commode',22.5,6.8,.7,.45,180);}
furniture('ground','cafe_counter','cafe_counter',2.5,11.25,3.4,.8,0,{height:1.06});
furniture('ground','espresso','cafe_espresso',2.5,11.25,.8,.57,0,{height_offset:1.06});
furniture('ground','cafe_island','kitchen_island',6.8,11.7,1.8,.8,90);
for(let i=0;i<3;i++)furniture('ground','cafe_stool'+i,'stool_bar',5.75,11.1+i*.65,.4,.4,90);
furniture('ground','cafe_sink','kitchen_sink',.55,12.4,.7,.6,90);furniture('ground','cafe_fridge','kitchen_fridge',7.4,17.3,.75,.7,90);
for(const [x,z,key] of [[2,14,'a'],[5.7,14,'b'],[2,16.6,'c'],[5.7,16.6,'d']]){furniture('ground','cafe_table_'+key,'dining_table',x,z,1.1,.95);for(const [dx,dz,rot,tag] of [[-.95,0,90,'w'],[.95,0,270,'e'],[0,.95,0,'s']])furniture('ground','cafe_'+key+'_seat_'+tag,'chair',x+dx,z+dz,.46,.46,rot);}
furniture('ground','reception_desk','cafe_counter',10.2,13.1,2.6,.8,0,{height:1.02});furniture('ground','reception_chair','desk_chair',10.2,12.05,.52,.54,180);
furniture('ground','waiting_sofa','sofa',14.6,13.8,2,.9,270);furniture('ground','waiting_table','coffee_table',13.3,13.8,1.1,.5,90);
furniture('ground','waiting_chair_a','single_sofa',14.5,16.2,.85,.85,0);furniture('ground','waiting_chair_b','single_sofa',14.5,11.15,.85,.85,180);
for(const [f,x,z,key] of [['ground',.35,4,'gbook'],['upper',.35,4,'ubook']])furniture(f,key,'bookcase',x,z,.9,.35,90);
for(const [f,x,z,key] of [['ground',11.4,.65,'gp1'],['ground',.6,17.4,'gp2'],['ground',8.5,17.4,'gp3'],['ground',15.5,17.4,'gp4'],['upper',7.4,.6,'up1'],['upper',23.35,.65,'up2'],['upper',8.5,17.4,'up3']])furniture(f,key,'plant',x,z,.45,.45,0,{height:1.1});
// The terrace remains a room slab with perimeter railings, not an indoor room or roof.
for(const [x,z,key] of [[18.1,13.3,'a'],[21.9,13.3,'b']])add({op:'place_outdoor',floor_id:'upper',ref:'terrace_patio_'+key,type:'patio_set',x,z,width:2.2,depth:1.8});
for(const x of [19.1,20.9])add({op:'place_outdoor',floor_id:'upper',ref:'terrace_bench_'+x,type:'bench',x,z:16.7});
for(const [x,z,key] of [[17,11,'a'],[23,11,'b'],[17,17,'c'],[23,17,'d']])add({op:'place_outdoor',floor_id:'upper',ref:'terrace_planter_'+key,type:'planter',x,z,width:.65,depth:.65,color:'#B4BAAB'});
const light=(f,key,type,x,z,height=2.55,intensity=1.7,color='#FFF4DF')=>add({op:'add_light',floor_id:f,ref:'light_'+key,type,anchor:{kind:'point',x,z},height,intensity,color,enabled:true,cast_shadow:false});
// One gentle ambient fixture for each small room; larger work areas get task-aligned fixtures.
for(const r of rooms){if(['g_open_coworking','u_quiet_coworking','u_team_studio','u_roof_terrace'].includes(r.ref))continue;
const x=r.x+r.w/2,z=r.z+r.d/2;if(r.zone==='corridor'&&r.w>10){for(const xx of new Set([r.x+Math.min(6,r.w/2),r.x+r.w-Math.min(6,r.w/2)]))light(r.f,r.ref+'_'+xx,'ceiling_recessed',xx,z,2.55,1.4);}
else light(r.f,r.ref,'ceiling_recessed',x,z,2.55,r.zone==='service'?1.1:1.8);}
for(const [f,xs,zs,prefix] of [['ground',[2,6,10],[2.2,5.8],'cowork'],['upper',[2,6],[2.2,5.8],'quiet'],['upper',[10,14],[12,16],'team']])for(const x of xs)for(const z of zs)light(f,prefix+'_'+x+'_'+z,'track_lighting',x,z,2.52,1.6,'#FFF8F0');
light('ground','cafe_pendant','ceiling_pendant',4,15.3,2.35,2);light('ground','reception_pendant','ceiling_pendant',10.2,13.1,2.35,1.8);
light('upper','boardroom_pendant','ceiling_pendant',18.5,2.5,2.35,2);
for(const x of [17,23])light('upper','terrace_'+x,'outdoor_bollard',x,16,.6,1.5,'#FFE7BD');
const req=[{item:'desk',quantity:68},{item:'desk_chair',quantity:68},{item:'cafe_counter',room_id:'g_cafe_lounge',quantity:1},{item:'cafe_espresso',room_id:'g_cafe_lounge',quantity:1},
{item:'chair',room_id:'g_training_events',quantity:18},{item:'chair',room_id:'u_boardroom',quantity:12},{item:'chair',room_id:'g_meeting_01',quantity:6},{item:'chair',room_id:'g_meeting_02',quantity:6},
{item:'stairs-u',quantity:1},{item:'patio_set',floor_id:'upper',quantity:2},
{kind:'dimensions',item:'Open coworking',room_id:'g_open_coworking',width:12,depth:8,tolerance:.01},
{kind:'dimensions',item:'Roof terrace',room_id:'u_roof_terrace',width:8,depth:8,tolerance:.01}];
const routes=[{label:'Reception to open coworking',floor_id:'ground',from:{x:12,z:16.7},to:{x:4,z:4},clearance:.8},
{label:'Reception to cafe',floor_id:'ground',from:{x:12,z:16.7},to:{x:4.4,z:12.4},clearance:.8},
{label:'Reception to stair approach',floor_id:'ground',from:{x:12,z:16.7},to:{x:19.6,z:8.5},clearance:.8},
{label:'Upper landing to boardroom',floor_id:'upper',from:{x:18.4,z:8.5},to:{x:13.2,z:2.5},clearance:.8},
{label:'Upper landing to team studio',floor_id:'upper',from:{x:18.4,z:8.5},to:{x:12,z:14},clearance:.8},
{label:'Upper landing to terrace',floor_id:'upper',from:{x:18.4,z:8.5},to:{x:20,z:15},clearance:.8}];
if(ops.length>500)throw Error('Build exceeds operation limit: '+ops.length);
const batches=[];for(let i=0;i<ops.length;i+=100)batches.push(ops.slice(i,i+100));
const build={batches,handoff:'draft',auto_repair:true,design_brief:{building_type:'office',style:'Warm contemporary coworking headquarters',mood:'Bright, calm and professional',palette:{dominant:'#f5f3ed',secondary:'#c9ad83',accent:'#8e9b84'},outdoor:true,brief:'Build the two-level Coworking Headquarters concept from the saved 24 x 18 metre floor plan, with 68 dedicated workpoint desks, ground-floor shared work/reception/cafe/training and upper quiet work/private offices/boardroom/team studio/64 m2 open-air roof terrace. Preserve the corridor widths, room coordinates and aligned U stair. Six compact phone booths and four WC cubicles are additional to the 68 dedicated workpoints. Use explicit oak desks with monitors, task chairs, sage meeting and lounge seating, gray woven carpet in work zones, white painted interior/facade walls, smooth concrete in service/circulation/social zones and oak terrace decking. Keep the entrance/reception-to-corridor path clear. Use clear storefront glazing as supported glass-partition assemblies. Every placed light is a powered fixture; provide daylight plus warm general and task fixtures with individual on/off controls. Explicit upper flat-roof sections exclude the terrace. This is a new private commercial showcase, not a change to existing projects; no publishing.'},requested_requirements:req,requested_routes:routes};
for(const o of ops){if(o.op==='add_stair')o.x=18.4;if(o.op==='add_room'&&/phone/.test(o.ref)){o.wall_thickness=.08;o.label=o.label.replace('Phone Booth','Phone');}if(o.op==='add_opening'&&o.width===.78)o.width=.84;}
for(const r of req)if(r.room_id)r.floor_id=r.room_id.startsWith('u_')?'upper':'ground';
for(const o of ops){
 if(o.op==='place_furniture'&&/chair|sofa|stool/.test(o.asset_id))o.rotation=(o.rotation+180)%360;
 if(o.op==='place_furniture'&&/^(ground|quiet)_pod_.*5_8/.test(o.ref))o.z-=.3;
 if(o.op==='place_furniture'&&o.ref.startsWith('quiet_pod_6_'))o.x-=.4;
 if(o.op==='place_furniture'&&o.ref.endsWith('_vanity')){o.x=21.6;o.z=7.5;o.rotation=0;}
 if(o.op==='add_opening'&&/^[gu]_wc[12]$/.test(o.room_id)&&o.type==='door')o.variant='door-sliding';
 if(o.op==='place_furniture'&&o.ref.startsWith('training_chair_')){const row=Number(o.ref.split('_')[2]);o.z=12.8+row*1.6;}
 if(o.op==='add_opening'&&(/^u_office_0[1-4]$/.test(o.room_id)||o.room_id==='u_private_office_a')&&o.type==='door')o.position=3.15;
}
req.find(r=>r.item==='stairs-u').kind='stair_direction';req.find(r=>r.item==='stairs-u').rotation=180;
// Railings are not indoor spaces in the MCP dimensions inspector; retain the terrace in the brief and explicit room geometry.
build.requested_requirements=req.filter(r=>r.item!=='Roof terrace');
const request={name:'Coworking Headquarters — Commercial Showcase',request_id:crypto.randomUUID(),build_json:JSON.stringify(build)};
fs.writeFileSync('examples/coworking-headquarters/roomsketch-build.json',JSON.stringify(build,null,2));fs.writeFileSync('examples/coworking-headquarters/roomsketch-request.json',JSON.stringify(request,null,2));
console.log(JSON.stringify({operations:ops.length,batches:batches.length,rooms:rooms.length,desks:ops.filter(o=>o.op==='place_furniture'&&o.asset_id==='desk').length,lights:ops.filter(o=>o.op==='add_light').length,request_id:request.request_id}));
