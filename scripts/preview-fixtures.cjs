// Small catalog illustrations for non-furniture assets whose editor meshes
// depend on a host wall, terrain, light state or floor-to-floor measurements.
const T = require('three')
exports.fixture = function fixture(group,id) {
    const model=new T.Group()
    const wood=0xaf8058, iron=0x41413f, stone=0xc6c0b5, glass=0xadc4ca, light=0xffe6ae, green=0x627652
    const mesh=(geometry,x,y,z,color)=>{
        const m=new T.Mesh(geometry,new T.MeshStandardMaterial({color}))
        m.position.set(x,y,z)
        model.add(m)
        return m
    }
    const box=(x,y,z,w,h,d,c=iron)=>mesh(new T.BoxGeometry(w,h,d),x,y,z,c)
    const cyl=(x,y,z,r,h,c=iron,top=r)=>mesh(new T.CylinderGeometry(top,r,h,32),x,y,z,c)
    const ball=(x,y,z,r,c=light)=>mesh(new T.SphereGeometry(r,24,16),x,y,z,c)
    const sides=[-1,1]
    const post=(x=0)=>cyl(x,.55,0,.03,1.1)
    if(group==='Furniture') {
        switch (id) {
            case 'shoe_rack':
                for (const side of sides) box(side*.61,.38,0,.05,.76,.48,wood)
                for(const y of [.07,.31,.55,.75]) box(0,y,0,1.23,.042,.48,wood)
                break
            case 'chimney': box(0,.5,0,.43,.78,.31,stone); box(0,.13,0,1.07,.11,.66); box(0,.07,0,.98,.02,.59,light); break
            case 'painting': box(0,.5,0,1.22,1,.06,wood); box(0,.5,.035,1.14,.92,.02,stone)
                cyl(-.19,.59,.053,.23,.022,0xb15638).rotation.x=Math.PI/2
                box(.09,.33,.074,.76,.19,.021,green); break
            case 'led_strip': return fixture('Lighting','shelf_strip')
            case 'wall_panel_pvc':
                for(let i=-6;i<=6;i++) box(i*.096,1,0,.087,2,.092,wood)
                break
            case 'kitchen_countertop_slab': box(0,.04,0,1.63,.08,.68,stone); break
            case 'kitchen_backsplash_panel':
                for(let x=-3;x<=3;x++) for(let y=0;y<4;y++) box(x*.22,y*.2,0,.216,.196,.048,stone)
                break
            default: throw new Error(id)
        }
    } else if (id.endsWith('string_lights')) {
        for(const side of sides) post(side)
        for(let i=-6;i<=6;i++) {
            const y=.83+i*i*.007
            box(i/6,y,0,.18,.014,.014).rotation.z=i*.083
            cyl(i/6,y-.036,0,.024,.074)
            ball(i/6,y-.115,0,.055)
        }
    } else if(group==='Lighting') {
        switch(id) {
            case 'floor_lamp': post(); cyl(0,.027,0,.186,.054); cyl(0,1.15,0,.29,.34,light,.178); break
            case 'wall_tube': box(0,.23,0,.92,.052,.045); box(0,.23,.034,.88,.042,.032); break
            case 'wall_globe': box(0,.22,0,.14,.14,.045,wood); box(0,.17,.06,.03,.032,.14,wood); ball(0,.24,.12,.08); break
            case 'wall_sconce': box(0,.25,0,.19,.5,.06); box(0,.22,.1,.09,.05,.22,wood); ball(0,.31,.21,.135); break
            case 'ceiling_pendant': post(); cyl(0,1.1,0,.16,.08); cyl(0,.16,0,.46,.32,wood,.115); cyl(0,0,0,.42,.03,light); break
            case 'ceiling_recessed': cyl(0,.09,0,.28,.16,stone); cyl(0,.01,0,.39,.048); cyl(0,-.02,0,.31,.02,light); model.rotation.x=-1.32; break
            case 'track_lighting': box(0,.33,0,1.6,.056,.07)
                for(const x of [-.6,0,.6]) { cyl(x,.19,0,.098,.27).rotation.x=-.55; cyl(x,.074,.073,.083,.012,light).rotation.x=-.55 } break
            case 'chandelier': post()
                for(let i=0;i<6;i++) {
                    const a=i*Math.PI/3
                    box(0,.18,0,.03,.03,1.15,wood).rotation.y=a
                    ball(.57*Math.sin(a),.25,.57*Math.cos(a),.126)
                } break
            case 'shelf_strip': box(0,.07,0,1.4,.14,.24,wood); box(0,.031,.126,1.36,.049,.02,light); break
            case 'spotlight': cyl(0,.05,0,.19,.1); cyl(0,.16,0,.04,.2); cyl(0,.37,0,.18,.43).rotation.x=1.14; cyl(0,.46,.199,.154,.02,light).rotation.x=1.14; break
            case 'outdoor_bollard': cyl(0,.46,0,.125,.92); cyl(0,.92,0,.121,.22,light); cyl(0,1.04,0,.135,.05); break
            default: throw new Error(id)
        }
    } else if(group==='Outdoor') {
        switch(id) {
            case 'bench':
                for(const x of sides) box(x*.7,.24,0,.08,.48,.54)
                for(let i=-2;i<=2;i++) box(0,.5,i*.119,1.88,.05,.102,wood)
                for(const y of [.64,.81,.98]) box(0,y,-.262,1.88,.138,.053,wood)
                for(const x of sides) box(x*.7,.75,-.3,.055,.59,.05)
                break
            case 'mailbox': post(); box(0,1,0,.45,.33,.57,green); box(0,1.173,0,.5,.043,.61); box(0,1.059,.287,.31,.058,.02); break
            case 'dustbin': cyl(0,.36,0,.229,.72,green,.296); cyl(0,.743,0,.312,.068); cyl(0,.783,0,.162,.018,stone); break
            case 'crosswalk': box(0,0,0,2,.1,1.24); for(let i=-3;i<=3;i++) box(i*.274,.06,0,.14,.015,.92,0xf4f2ec); break
            case 'patio_umbrella': post(); cyl(0,.04,0,.21,.08); cyl(0,1.12,0,.79,.3,0xb36243,.04); break
            case 'patio_set': cyl(0,.75,0,.54,.064,wood); cyl(0,.37,0,.068,.74); cyl(0,.04,0,.32,.08)
                for(const x of sides) {box(x*.79,.44,0,.41,.052,.45,wood);box(x*.98,.65,0,.05,.43,.45,wood)
                    for(const z of sides) box(x*.79,.21,z*.19,.37,.42,.032)} break
            case 'planter': box(0,.23,0,1,.46,.5,wood); for(let i=-2;i<=2;i++) ball(i*.18,.49,0,.205,green); break
            case 'bollard': cyl(0,.45,0,.105,.9); cyl(0,.8,0,.107,.072,stone); ball(0,.9,0,.105,iron); break
            case 'outdoor_railing': for(let i=-5;i<=5;i++) box(i*.19,.5,0,.036,1,.036)
                for(const y of [.12,1]) box(0,y,0,1.96,.069,.065); break
            case 'awning': for(let i=-4;i<=4;i++) {const c=i%2?stone:green;box(i*.2,.5,0,.2,.04,.9,c).rotation.x=.52;box(i*.2,.2,.39,.2,.168,.032,c)} break
            case 'sandwich_board': for(const z of sides) box(0,.54,z*.153,.61,1.12,.054,wood).rotation.x=-z*.28
                box(0,.58,.177,.52,.88,.02).rotation.x=-.28; break
            case 'terrace': case 'sidewalk': case 'landscape_tile':
                for(let i=-2;i<=2;i++) for(const z of sides) box(i*.34,0,z*.39,.33,.106,.765,id==='terrace'?wood:id==='sidewalk'?stone:green); break
            default: throw new Error(id)
        }
    } else if(id.startsWith('stairs')) {
        if(id==='stairs-ramp') box(0,.5,0,1,.16,2.86,stone).rotation.x=.34
        else for(let i=0;i<14;i++) {
            let x=0,z=-i*.21,a=0
            if(id==='stairs-l' && i>=7) {x=(i-5)*.21;z=-1.74;a=Math.PI/2}
            if(id==='stairs-u' && i>=7) {x=1;z=(i-13)*.21}
            if(id==='stairs-spiral') {a=i*.41;x=.52*Math.cos(a);z=-.52*Math.sin(a);cyl(0,1,0,.064,2.12)}
            box(x,i*.15,z,1,.082,id==='stairs-spiral'?.38:.21,wood).rotation.y=a
            cyl(x+.46*Math.cos(a),i*.15+.265,z-.46*Math.sin(a),.017,.58)
        }
    } else if(id==='opening-archway'||id==='opening-passage') {
        for(const side of sides) box(side*.61,.91,0,.14,1.82,.22,stone)
        if(id.endsWith('archway')) mesh(new T.TorusGeometry(.61,.094,12,40,Math.PI),0,1.82,0,stone)
        else box(0,1.89,0,1.36,.14,.22,stone)
    } else {
        const window=id.startsWith('window'), door=id.startsWith('door-swing')||id==='door-pocket'
        const n=id.endsWith('panorama')?6:/quad|folding/.test(id)?4:/bay|storefront/.test(id)?3:/double|casement|sliding|elevator/.test(id)?2:1
        const w=id==='door-garage'?2.8:window?1.15:.92, h=window?1.34:2.14
        for(let i=0;i<n;i++) {
            const x=(i-(n-1)/2)*w
            const panel=new T.Group()
            const count=model.children.length
            box(0,h/2,0,w-.046,h-.054,.061,door?wood:id==='elevator'?stone:glass)
            for(const side of sides) {
                box(side*(w-.039)/2,h/2,0,.039,h,.115)
                box(0,h/2+side*(h-.056)/2,0,w,.056,.115)
            }
            if(door) box((i?-1:1)*.34,.99,.068,.045,.29,.066)
            if(id==='door-garage') for(let j=1;j<8;j++) box(0,j*h/8,.034,w,.019,.015)
            panel.add(...model.children.slice(count))
            panel.position.set(x,0,id==='window-bay'?-.19*Math.abs(x):id.includes('sliding')?(i%2)*.09:0)
            panel.rotation.y=id==='door-folding'?(i%2?-.4:.4):id==='window-bay'?x*.31:id==='window-casement'?x*.58:0
            model.add(panel)
        }
        if(id==='window-skylight') model.rotation.x=-1.17
        if(id==='elevator') {box(0,1.08,-.1,2.36,2.46,.26,iron);box(1.04,1.1,.05,.127,.34,.047,light)}
        if(id==='door-pocket') box(-.85,1.07,0,1,2.14,.17,stone)
    }
    return model
}
