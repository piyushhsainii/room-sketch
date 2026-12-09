const fs=require('node:fs'),path=require('node:path'),sharp=require('sharp');
const out='examples/coworking-headquarters',S=25;
let p=[];const add=s=>p.push(s);const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;');
const text=(x,y,s,size=12,fill='#343b3e',anchor='start',weight=400)=>add(`<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(s)}</text>`);
const rect=(x,y,w,h,fill,stroke='none',sw=1,rx=0)=>add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`);
const line=(x1,y1,x2,y2,color='#3d4548',sw=1)=>add(`<path d="M${x1} ${y1}L${x2} ${y2}" fill="none" stroke="${color}" stroke-width="${sw}"/>`);
const circle=(x,y,r,fill,stroke='none')=>add(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}"/>`);
const fills={work:'#e9eef0',meet:'#e5edef',social:'#efe6da',service:'#ecebe5',corridor:'#faf9f5',terrace:'#e3eadc',office:'#eee9e0'};
const rooms0=[['Open coworking',0,0,12,8,'work'],['Meeting 01',12,0,6,3,'meet'],['Meeting 02',18,0,6,3,'meet'],['Meeting access',12,3,12,2,'corridor'],['Core access',12,5,2,3,'corridor'],['Phone booths',14,5,3,3,'service'],['Stair',17,5,4,3,'service'],['Washrooms',21,5,3,3,'service'],['Main circulation',0,8,24,2,'corridor'],['Cafe + lounge',0,10,8,8,'social'],['Reception',8,10,8,8,'social'],['Training + events',16,10,8,8,'work']];
const rooms1=[['Quiet coworking',0,0,8,8,'work'],['Private office A',8,0,4,4,'office'],['Private office B',8,4,4,4,'office'],['Boardroom',12,0,12,5,'meet'],['Core access',12,5,2,3,'corridor'],['Phone booths',14,5,3,3,'service'],['Stair',17,5,4,3,'service'],['Washrooms',21,5,3,3,'service'],['Main circulation',0,8,24,2,'corridor'],['Office 01',0,10,3,4,'office'],['Office 02',5,10,3,4,'office'],['Office 03',0,14,3,4,'office'],['Office 04',5,14,3,4,'office'],['Office access',3,10,2,8,'corridor'],['Team studio',8,10,8,8,'work'],['Roof terrace',16,10,8,8,'terrace']];
add('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1100" viewBox="0 0 1600 1100">');rect(0,0,1600,1100,'#f8f7f3');
text(80,65,'COWORKING HEADQUARTERS',29,'#20292d','start',700);text(80,94,'Two levels. Shared energy downstairs. Focus and retreat upstairs.',15,'#6e7779');
text(1520,63,'CONCEPT 01',11,'#737c78','end',700);text(1520,87,'24 × 18 m / level',13,'#343b3e','end',600);
line(80,120,1520,120,'#d7d9d4');
text(80,162,'01  GROUND FLOOR',16,'#263236','start',700);text(880,162,'02  UPPER FLOOR',16,'#263236','start',700);
text(80,187,'Shared work · welcome · hospitality · events',12,'#6e7779');text(880,187,'Quiet work · private offices · team space · terrace',12,'#6e7779');
let ox=80,oy=240;
const R=(x,z,w,d,fill,stroke='#a6a9a2',sw=.8)=>rect(ox+x*S,oy+z*S,w*S,d*S,fill,stroke,sw);
const L=(x,z,x2,z2,c='#5d6668',sw=1)=>line(ox+x*S,oy+z*S,ox+x2*S,oy+z2*S,c,sw);
const T=(x,z,s,size=11,fill='#344144',weight=600)=>text(ox+x*S,oy+z*S,s,size,fill,'middle',weight);
const C=(x,z,r,fill,stroke)=>circle(ox+x*S,oy+z*S,r*S,fill,stroke);
function chair(x,z){R(x-.22,z-.22,.44,.44,'#aeb8b8','#7e8d90',.7)}
function pod(x,z){R(x-1.4,z-.7,2.8,1.4,'#d5c3a8','#8c8c7e',.8);L(x,z-.7,x,z+.7,'#899393',.8);L(x-1.4,z,x+1.4,z,'#899393',.8);for(const dx of [-.7,.7])for(const dz of [-1.05,1.05]){chair(x+dx,z+dz);R(x+dx-.22,z+Math.sign(dz)*.24-.1,.44,.2,'#566469')}}
function deskPair(x,z){R(x-1,z-.35,2,.7,'#d5c3a8','#8c8c7e',.8);chair(x-.5,z+.85);chair(x+.5,z+.85)}
function doorH(x,z,w,north=true){const d=north?-1:1;L(x,z,x+w,z,fills.corridor,7);L(x,z,x,z+d*w,'#75807f',1);add(`<path d="M${ox+(x+w)*S} ${oy+z*S} A${w*S} ${w*S} 0 0 ${north?0:1} ${ox+x*S} ${oy+(z+d*w)*S}" stroke="#9da6a0" stroke-width=".8" fill="none"/>`)}
function doorV(x,z,w,east=true){const d=east?1:-1;L(x,z,x,z+w,fills.corridor,7);L(x,z,x+d*w,z,'#75807f',1);add(`<path d="M${ox+x*S} ${oy+(z+w)*S} A${w*S} ${w*S} 0 0 ${east?1:0} ${ox+(x+d*w)*S} ${oy+z*S}" stroke="#9da6a0" stroke-width=".8" fill="none"/>`)}
function passage(x,z,w){L(x,z,x+w,z,fills.corridor,7)}
function core(upper){
 for(let i=1;i<3;i++)L(14+i,5,14+i,8,'#7e8784',1.2);
 for(let i=0;i<3;i++){R(14.12+i,5.65,.76,.45,'#d5c3a8');chair(14.5+i,6.65);doorH(14.1+i,8,.8)}
 T(15.5,5.38,'PHONE × 3',8);
 R(17.35,5.35,3.3,.55,'#d1d6cf');for(let j=0;j<10;j++){L(17.35,5.9+j*.18,18.7,5.9+j*.18,'#98a19d',.7);L(19.3,5.9+j*.18,20.65,5.9+j*.18,'#98a19d',.7)}
 L(19,5.9,19,7.65,'#586664',1);add(`<path d="M${ox+18.82*S} ${oy+6.15*S}L${ox+19*S} ${oy+5.95*S}L${ox+19.18*S} ${oy+6.15*S}" fill="none" stroke="#586664"/>`);T(19,7.9,upper?'STAIR / DN':'STAIR / UP',8);doorH(17.45,8,1.15);
 L(21,6.45,24,6.45,'#8e9791');L(22.5,5,22.5,6.45,'#8e9791');for(const x of [21.75,23.25]){R(x-.25,5.25,.5,.7,'#fff','#a0aaa2');C(x,5.8,.23,'#fff','#a0aaa2')};R(21.3,6.8,.65,.4,'#fff','#a0aaa2');T(22.6,7.55,'WCs',9);doorH(22.5,8,1);
 passage(12.1,8,1.8);passage(12.1,5,1.8);
}
function windows(upper){for(const a of [[.8,0,10.4,0],[12.7,0,23.2,0],[.8,18,7.2,18],[8.8,18,15.2,18],[0,.8,0,7.2],[0,10.8,0,17.2],[24,.8,24,7.2]])L(...a,'#6f9aab',3);if(!upper)L(24,10.8,24,17.2,'#6f9aab',3);}
function dimensions(){const y=oy-24;line(ox,y,ox+600,y,'#939d98');for(const x of [ox,ox+600])line(x,y-5,x,y+5,'#939d98');text(ox+300,y-7,'24.0 m',11,'#6e7779','middle');const x=ox-25;line(x,oy,x,oy+450,'#939d98');for(const yy of [oy,oy+450])line(x-5,yy,x+5,yy,'#939d98');text(x-9,oy+230,'18 m',10,'#6e7779','end');}
function floor(upper){ox=upper?880:80;oy=240;rect(ox-6,oy-6,612,462,'#fff','#343f43',1.6);for(const [name,x,z,w,d,kind] of upper?rooms1:rooms0)R(x,z,w,d,fills[kind],'#4e5b5d',2.2);windows(upper);core(upper);T(6,9.25,'2.0 m MAIN CIRCULATION',9,'#929b95');T(18.5,9.25,'2.0 m MAIN CIRCULATION',9,'#929b95');
 if(!upper){
 for(const x of [2,6,10])for(const z of [2.2,5.8])pod(x,z);T(6,4,'OPEN COWORKING',12);T(6,4.48,'24 desks · 96 m²',9,'#79847f',400);passage(5.1,8,1.8);
 for(const x of [15,21]){R(x-1.3,1.15,2.6,.9,'#d5c3a8');for(const dx of [-.9,0,.9]){chair(x+dx,.63);chair(x+dx,2.55)}T(x,.43,x===15?'MEETING 01':'MEETING 02',9);doorH(x-1.7,3,1)}T(19,4.2,'MEETING ACCESS',8,'#929b95');
 R(.6,10.6,5.1,.8,'#cab89c');R(.7,10.7,.7,.5,'#717e79');R(6,10.7,1.3,2,'#d5c3a8');for(const z of [11,11.8,12.6])C(5.6,z,.18,'#aeb8b8');
 for(const x of [2,5.7])for(const z of [14,16.6]){C(x,z,.54,'#d5c3a8','#9e9d8c');for(const [dx,dz] of [[-.9,0],[.9,0],[0,.9]])chair(x+dx,z+dz)}T(4,12.7,'CAFÉ + LOUNGE',11);T(4,13.15,'64 m²',9,'#79847f',400);passage(3.5,10,1.8);
 R(9,12.5,3.5,.8,'#cfb68e');R(9,13.1,.8,1.6,'#cfb68e');R(13.4,11.5,1.8,.8,'#adbdb8');R(13.4,14.5,1.8,.8,'#adbdb8');R(13.8,12.7,1,.8,'#e2d6c2');T(11.8,11.3,'RECEPTION',11);T(11.8,11.75,'Welcome + waiting',9,'#79847f',400);passage(11.1,10,1.8);doorH(11.1,18,1.8);
 for(let row=0;row<3;row++)for(let col=0;col<6;col++)chair(17.2+col*1.12,13.1+row*1.15);R(17.4,10.65,5.2,.18,'#647472');T(20,17.05,'TRAINING + EVENTS',11);T(20,17.5,'18 seats · flexible layout',9,'#79847f',400);doorH(19.2,10,1.6,false);
 }else{
 for(const x of [2,6])for(const z of [2.2,5.8])pod(x,z);T(4,4,'QUIET COWORKING',10);T(4,4.5,'16 desks · 64 m²',9,'#79847f',400);passage(3.2,8,1.6);
 deskPair(10,1.3);deskPair(10,5.3);T(10,3.4,'OFFICE A',9);T(10,7.4,'OFFICE B',9);doorV(8,2.25,.9);doorH(9.1,8,.9);
 R(15,1.8,7,1.4,'#d5c3a8','#92998f');for(let i=0;i<5;i++){chair(16+i*1.2,1.15);chair(16+i*1.2,3.85)}chair(14.5,2.5);chair(22.5,2.5);T(18,4.55,'BOARDROOM / 12 PEOPLE',11);doorH(12.4,5,1.2);
 for(const [x,z,n] of [[1.5,11.25,'01'],[6.5,11.25,'02'],[1.5,15.25,'03'],[6.5,15.25,'04']]){deskPair(x,z);T(x,z+2.2,'OFFICE '+n,9)}for(const z of [11.4,15.4]){doorV(3,z,.9,false);doorV(5,z,.9,true)}passage(3.1,10,1.8);
 for(const x of [10,14])for(const z of [12,16])pod(x,z);T(12,14,'TEAM STUDIO',11);T(12,14.5,'16 desks · 64 m²',9,'#79847f',400);doorH(11.2,10,1.6,false);
 for(const x of [17.2,22.8])for(const z of [11.1,16.9])C(x,z,.4,'#9eb28c');for(const x of [18.2,21.8]){C(x,13.3,.7,'#d2bfa0');for(const [dx,dz] of [[-1,0],[1,0],[0,1]])chair(x+dx,13.3+dz)}R(17.2,16,4.9,.65,'#c9d5bf');T(20,11.2,'ROOF TERRACE',11);T(20,11.65,'Open air · 64 m²',9,'#65785d',400);L(16,18,24,18,'#91adad',3);L(24,10,24,18,'#91adad',3);doorH(19.2,10,1.6,false);doorV(16,14.6,1.2,true);
 }
 dimensions();
}
floor(false);floor(true);
text(380,735,'MAIN ENTRANCE',10,'#5c6968','middle',700);line(380,722,380,704,'#5c6968',1.2);add('<path d="M375 709L380 703L385 709" fill="none" stroke="#5c6968"/>');
line(80,780,1520,780,'#d7d9d4');text(80,822,'A HEADQUARTERS THAT WORKS AS A WALKTHROUGH',15,'#263236','start',700);
text(80,853,'Arrival → reception → shared workspace → stairs → quiet work → terrace',14,'#64716d');
text(80,902,'68',31,'#263236','start',700);text(80,925,'workpoints',12,'#737e77');
text(270,902,'864 m²',31,'#263236','start',700);text(270,925,'gross floor area, including terrace',12,'#737e77');
text(650,902,'12 + 12',31,'#263236','start',700);text(650,925,'meeting seats + boardroom seats',12,'#737e77');
text(1050,902,'64 m²',31,'#263236','start',700);text(1050,925,'open-air terrace',12,'#737e77');
let lx=80;for(const [name,kind] of [['Workspaces','work'],['Meeting rooms','meet'],['Social / welcome','social'],['Private offices','office'],['Shared core','service'],['Terrace','terrace']]){rect(lx,974,14,14,fills[kind],'#b7bfb4',.8,2);text(lx+23,986,name,11,'#64716d');lx+=225;}
text(80,1050,'Concept layout · indicative dimensions · north is up · furniture shown diagrammatically',11,'#8a938a');
text(1520,1050,'ROOMSKETCH / COMMERCIAL CONCEPT SERIES',10,'#8a938a','end',600);add('</svg>');
const svg=p.join('');fs.writeFileSync(path.join(out,'coworking-headquarters-floor-plan.svg'),svg);fs.writeFileSync(path.join(out,'concept-layout.json'),JSON.stringify({footprint_m:{width:24,depth:18},gross_floor_area_m2:864,terrace_m2:64,workpoints:68,ground_floor:rooms0.map(([label,x,z,width,depth,zone])=>({label,x,z,width,depth,zone})),upper_floor:rooms1.map(([label,x,z,width,depth,zone])=>({label,x,z,width,depth,zone}))},null,2));
sharp(Buffer.from(svg)).resize({width:2400}).png().toFile(path.join(out,'coworking-headquarters-floor-plan.png')).then(()=>console.log(path.resolve(out,'coworking-headquarters-floor-plan.png'))).catch(e=>{console.error(e.message);process.exitCode=1});
