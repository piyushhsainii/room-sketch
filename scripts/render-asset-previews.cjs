// Run with node scripts/render-asset-previews.cjs from the project root.
const fs = require('node:fs')
const T = require('three')
const sharp = require('sharp')
const compiler = require('./test-typescript.cjs')
require.extensions['.ts'] = require.extensions['.tsx'] = (mod, file) =>
    mod._compile(compiler.process(fs.readFileSync(file, 'utf8'), file).code, file)
const { REFERENCE_FURNITURE, referenceFurnitureTemplate } = require('../components/workspace/lib/reference-furniture')
const { CUSTOM_ASSETS, resolveFurnitureParts } = require('../components/workspace/lib/custom-furniture')
const { isCurtain } = require('../components/workspace/lib/curtain-placement')
const { FURNITURE_CATALOG } = require('../components/workspace/lib/constants')
const { LIGHT_FIXTURE_LABELS } = require('../components/workspace/lights-constant')
const { STAIRS_LABELS } = require('../components/workspace/lib/stairs-constants')
const { OUTDOOR_OBJECT_LABELS } = require('../components/workspace/lib/outdoor-constants')
const { OPENING_VARIANT_LABELS } = require('../components/workspace/lib/constants')

const { referenceFitHeight } = require('../components/workspace/lib/reference-furniture-info')
const { partGeometry } = require('../components/workspace/lib/part-geometry')
const { getFurnitureFootprintFor } = require('../components/workspace/lib/furniture-constants')
const { resolvedFurnitureHeight } = require('../components/workspace/lib/furniture-dimensions')
const { fixture } = require('./preview-fixtures.cjs')

function furniture(type) {
    if (type === 'lamp') return fixture('Lighting','floor_lamp')
    const item = { type, scale: 1 }
    const {w,d} = getFurnitureFootprintFor(item)
    const h = resolvedFurnitureHeight(item)
    if (REFERENCE_FURNITURE.has(type)) {
        const model = referenceFurnitureTemplate(type).clone()
        model.rotation.set(0,0,0)
        const size = new T.Box3().setFromObject(model).getSize(new T.Vector3())
        model.scale.set(w/size.x,h/referenceFitHeight(type,size.y),d/size.z)
        return model
    }
    if (!CUSTOM_ASSETS[type]) return fixture('Furniture',type)
    const model = new T.Group()
    for (const p of resolveFurnitureParts(type,[w,h,d])) {
        const mesh = new T.Mesh(partGeometry(type,p), new T.MeshStandardMaterial({
            color:p.color, metalness:p.metalness, opacity:p.alpha
        }))
        mesh.position.set(...p.position)
        mesh.scale.set(...p.size)
        mesh.rotation.set(p.pitch ?? 0,p.yaw ?? 0,0)
        model.add(mesh)
    }
    return model
}

// Orthographic CPU rasterizer. No browser, GPU or per-card WebGL contexts.
const N = 768
async function render(model, file) {
    const view = new T.Matrix4().lookAt(new T.Vector3(3,2.6,5),new T.Vector3(),new T.Vector3(0,1,0)).invert()
    const bounds = new T.Box3()
    const batches = []
    model.updateMatrixWorld()
    model.traverse(mesh => {
        if (!mesh.isMesh) return
        const g = mesh.geometry
        const matrix = view.clone().multiply(mesh.matrixWorld)
        const positions = g.attributes.position.clone().applyMatrix4(matrix)
        const normals = g.attributes.normal.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(matrix))
        bounds.union(new T.Box3().setFromBufferAttribute(positions))
        batches.push({positions,normals,indices:g.index?.array,mat:mesh.material})
    })
    const center = bounds.getCenter(new T.Vector3()), span = bounds.getSize(new T.Vector3())
    const scale = N*.91/Math.max(span.x,span.y)
    const rgba = Buffer.alloc(N*N*4)
    const depth = new Float32Array(N*N).fill(-Infinity)
    for (const {positions,normals,indices,mat} of batches.sort((a,b)=>b.mat.opacity-a.mat.opacity)) {
        const pts = [], shades = []
        const rgb = mat.color.clone().convertLinearToSRGB().toArray()
        for (let i=0;i<positions.count;i++) {
            const v = new T.Vector3().fromBufferAttribute(positions,i).sub(center).multiplyScalar(scale)
            pts.push([v.x+N/2,N/2-v.y,v.z])
            const {x,y,z} = new T.Vector3().fromBufferAttribute(normals,i)
            const light = Math.max(0,-.53*x+.69*y+.49*z)
            const spec = Math.pow(Math.max(0,-.30*x+.4*y+.866*z),18)
            shades.push(.68+.37*light+.1*y+spec*(.09+mat.metalness*.62))
        }
        for(let i=0;i<(indices?.length ?? pts.length);i+=3) {
            const a=indices?.[i]??i, b=indices?.[i+1]??i+1, c=indices?.[i+2]??i+2
            const [ax,ay,az]=pts[a], [bx,by,bz]=pts[b], [cx,cy,cz]=pts[c]
            const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
            if(det>=-1e-7) continue
            const right=Math.max(ax,bx,cx), bottom=Math.max(ay,by,cy)
            for(let y=Math.ceil(Math.min(ay,by,cy));y<=bottom;y++) {
                for(let x=Math.ceil(Math.min(ax,bx,cx));x<=right;x++) {
                    const u=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/det
                    const v=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/det
                    const t=1-u-v
                    if(Math.min(u,v,t)<-1e-6) continue
                    const z=u*az+v*bz+t*cz, j=y*N+x
                    if(depth[j]>=z) continue
                    depth[j]=z
                    const shade=u*shades[a]+v*shades[b]+t*shades[c]
                    const alpha=mat.opacity+(1-mat.opacity)*rgba[j*4+3]/255
                    for(let k=0;k<3;k++) {
                        const old=rgba[j*4+k], value=Math.min(255,255*rgb[k]*shade)
                        rgba[j*4+k]=Math.round(old+(value-old)*mat.opacity/alpha)
                    }
                    rgba[j*4+3]=Math.round(alpha*255)
                }
            }
        }
    }
    // Contact shading around joints and recessed panels.
    const offsets=[3,8,18,32].flatMap(r=>[r,-r,r*N,-r*N,r*(N+1),-r*(N+1),r*(N-1),-r*(N-1)].map(o=>[o,r]))
    for(let i=0;i<depth.length;i++) {
        if(!Number.isFinite(depth[i])) continue
        let occlusion=0
        for(const [offset,r] of offsets) {
            const dz=depth[i+offset]-depth[i]
            if(dz>r*.8 && dz<110) occlusion+=Math.min(1,(dz/r-.8)*.6)
        }
        for(let k=0;k<3;k++) rgba[4*i+k]*=1-occlusion*.023
    }
    if (!rgba.some(Boolean)) throw new Error('Empty image '+file)
    const output = await sharp(rgba,{raw:{width:N,height:N,channels:4}}).resize(384).webp({quality:92}).toBuffer()
    if (!fs.existsSync(file) || !output.equals(fs.readFileSync(file))) fs.writeFileSync(file,output)
}

async function main() {
    const dir='public/previews/studio'
    fs.mkdirSync(dir,{recursive:true})
    for (const [group,keys] of Object.entries({
        Furniture:FURNITURE_CATALOG.map(e=>e.type).filter(id=>!isCurtain(id) && !id.startsWith('studio_') && !Object.hasOwn(require('../components/workspace/lib/sofas.json'),id) && !['bed','wardrobe'].includes(id)),
        Lighting:Object.keys(LIGHT_FIXTURE_LABELS),
        Architecture:Object.keys({...OPENING_VARIANT_LABELS,...STAIRS_LABELS}),
        Outdoor:Object.keys(OUTDOOR_OBJECT_LABELS)
    })) {
        for(const id of keys) {
            if (process.argv.length > 2 && !process.argv.slice(2).includes(id)) continue
            await render(group==='Furniture'?furniture(id):fixture(group,id),dir+'/'+group+'-'+id+'.webp')
        }
        console.log(group,keys.length)
    }
}
main().catch(error=>{console.error(error);process.exitCode=1})
