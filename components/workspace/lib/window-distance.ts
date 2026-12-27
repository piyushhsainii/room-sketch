import { BufferGeometry, Color, Float32BufferAttribute, Vector3, type Camera, type Scene } from 'three'
import type { FloorPlanState } from './constants'

// Two terrain rings and sky share a draw. The different radii give the
// silhouettes parallax when walking. They never enter the editable model.
export function distanceGeometry(night: boolean, overcast: boolean) {
    const positions: number[] = [], colors: number[] = [], indices: number[] = []
    const haze = new Color(night ? '#24324a' : '#eeeae2')
    function band(distance: number, low: number, high: number, base: string, top: string, relief: number) {
        const start = positions.length / 3
        const colorsByHeight = [base,top].map(hex => new Color(hex).lerp(haze, overcast ? .55 : .18)
            .multiplyScalar(night ? .055 : overcast ? 1.35 : 2.3))
        for (let i = 0; i <= 256; i++) {
            const a = i * Math.PI / 128
            const phase = a + distance
            const ridge = .55*Math.cos(5*phase)+.24*Math.sin(13*phase)+.12*Math.sin(33*phase)+.09*Math.cos(91*phase)
            const x = distance*Math.sin(a), z = distance*Math.cos(a)
            positions.push(x,low,z,x,high+relief*ridge,z)
            const light = relief ? 1 + ridge * .14 : 1
            for (const color of colorsByHeight) {
                colors.push(color.r*light,color.g*light,color.b*light)
            }
            const j = start + i*2
            if (i) indices.push(j-2,j-1,j,j,j-1,j+1)
        }
    }
    band(1,-1,.13,'#798965','#93a57c',.042)
    band(2,-1,.19,'#a9b8ad','#a5b9bd',.09)
    band(3,-1,.35,'#fff1d9','#fff8ed',0)
    band(3,.35,2.5,'#fff8ed','#82b3df',0)
    const geometry = new BufferGeometry()
    geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
    geometry.setAttribute('color',new Float32BufferAttribute(colors,3))
    geometry.setIndex(indices)
    return geometry
}

const eye = new Vector3()
export function interiorView(fp: FloorPlanState, camera: Camera) {
    camera.getWorldPosition(eye)
    return eye.y > 0 && eye.y < fp.roomHeight && fp.rooms.some(room =>
        eye.x > room.x && eye.x < room.x + room.width && eye.z > room.z && eye.z < room.z + room.depth)
}

export function selectWindowDistance(scene: Scene, camera: Camera) {
    for (const child of scene.children) {
        const fp = child.userData.windowDistance
        if (fp) child.visible = interiorView(fp,camera)
    }
}
