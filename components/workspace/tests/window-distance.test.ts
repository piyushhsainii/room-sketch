import { Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Vector3 } from 'three'
import { distanceGeometry, interiorView } from '../lib/window-distance'
import type { FloorPlanState } from '../lib/constants'

test('only an active-floor interior camera sees the exterior', () => {
    const fp = {rooms:[{x:2,z:4,width:5,depth:3}], roomHeight:2.7} as FloorPlanState
    const camera = new PerspectiveCamera()
    camera.position.set(3,1.6,5)
    expect(interiorView(fp,camera)).toBe(true)
    camera.position.y = 3
    expect(interiorView(fp,camera)).toBe(false)
    camera.position.set(0,1.6,5)
    expect(interiorView(fp,camera)).toBe(false)
})

test('terrain silhouettes face the viewer and night has lower luminance', () => {
    const day = distanceGeometry(false,false), night = distanceGeometry(true,false)
    const mesh = new Mesh(day,new MeshBasicMaterial())
    const hits = new Raycaster(new Vector3(),new Vector3(1,0,.13).normalize()).intersectObject(mesh)
    expect(hits.length).toBeGreaterThanOrEqual(2)
    expect(night.attributes.color.getY(0)).toBeLessThan(day.attributes.color.getY(0))
    expect(day.index!.count/3).toBe(2048)
})
