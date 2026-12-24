import { BufferGeometry, Float32BufferAttribute } from 'three'

// Sample one continuous fold over both sides of the ceramic lip.
export function bathTowel() {
    const path = [[.22,.36],[.245,.51],[.267,.557],[.281,.573],[.305,.579],
        [.366,.579],[.387,.573],[.398,.554],[.4,.51],[.397,.4],[.395,.26]]
    const p: number[] = [], uv: number[] = [], indices: number[] = []
    for (const [row,[z,y]] of path.entries()) {
        for (let i=0;i<=40;i++) {
            const u=i/40, fold=Math.sin(22*u)+.35*Math.cos(39*u)
            const hang=Math.max(0,.55-y)
            p.push(-.45+.29*u, y+.003*fold+hang*.03*Math.cos(13*u), z+hang*.037*fold)
            uv.push(u,row/(path.length-1))
            const j=row*41+i
            if (i && row) indices.push(j-42,j-1,j, j-42,j,j-41)
        }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position',new Float32BufferAttribute(p,3))
    geometry.setAttribute('uv',new Float32BufferAttribute(uv,2))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    return geometry
}

// Signed distance to a rounded rectangular cross-section in the X/Z plane.
export function bathDistance(x: number, z: number, a: number, b: number, r: number) {
    const dx = Math.abs(x) - a + r, dz = Math.abs(z) - b + r
    return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - r
}

// Half-length, half-width and elevation, from underside around the lip to the drain.
const profile = [
    [.64,.25,0], [.675,.27,.006], [.69,.28,.025], [.705,.29,.065],
    [.78,.346,.32], [.834,.38,.505], [.845,.385,.54],
    [.843,.383,.552], [.836,.376,.562], [.825,.365,.565],
    [.77,.309,.565], [.759,.298,.562], [.752,.291,.552],
    [.748,.287,.535], [.723,.268,.38], [.68,.239,.22],
    [.658,.222,.168], [.635,.205,.14], [.605,.186,.125], [.56,.16,.12],
]

// Extract the zero contours once when building the shared template. Indexed
// triangles work with the normal picker, shadow map, exports and BVH tracer.
export function bathShell() {
    const positions: number[] = [], indices: number[] = [], uv: number[] = []
    const count = 96
    for (const [row, [a,b,y]] of profile.entries()) {
        for (let i=0; i<count; i++) {
            const angle = i * 2 * Math.PI / count
            const x = a*Math.cos(angle), z = b*Math.sin(angle)
            let low = 0, high = 1.5
            for (let step=0; step<18; step++) {
                const mid = (low+high)/2
                if (bathDistance(x*mid,z*mid,a,b,b*.98)>0) high=mid
                else low=mid
            }
            positions.push(x*low,y,z*low)
            uv.push(.5+x*low/1.69,.5+z*low/.77)
            const j=row*count+i, k=row*count+(i+1)%count
            if (row) indices.push(j-count,j,k, j-count,k,k-count)
        }
    }
    for (const row of [0,profile.length-1]) {
        const center=positions.length/3
        positions.push(0,profile[row][2],0)
        uv.push(.5,.5)
        for (let i=0; i<count; i++) {
            const j=row*count+i, k=row*count+(i+1)%count
            indices.push(center,row?k:j,row?j:k)
        }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
    geometry.setAttribute('uv',new Float32BufferAttribute(uv,2))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    return geometry
}
