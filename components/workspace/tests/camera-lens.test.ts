import { PerspectiveCamera, Vector3 } from 'three'
import { applyLens, applyPose, cropFrame, frameTile, imageSize, imageTiles, normalizeLens } from '../lib/camera-lens'

test('legacy views clear the previous lens, shift and focus', () => {
    const camera = new PerspectiveCamera(45, 1.5, .1, 1000)
    applyLens(camera, { level:true, shift:.22, focalMm:28, focusM:2 })
    applyLens(camera)
    expect(camera.fov).toBe(45)
    expect(camera.view?.enabled).toBe(false)
    expect(camera.userData.roomSketchLens).toEqual({})
    expect(normalizeLens({ focalMm:Infinity, shift:NaN, focusM:-1 })).toEqual({focusM:.2})
})

test('two point perspective keeps verticals parallel and preserves horizontal coverage', () => {
    const camera = new PerspectiveCamera(45, 1.6)
    applyPose(camera, {position:[0,2,4], target:[0,0,0], lens:{level:true, focalMm:35, shift:.25}})
    const bottom = new Vector3(1,0,0).project(camera)
    const top = new Vector3(1,2,0).project(camera)
    expect(top.x).toBeCloseTo(bottom.x)
    expect(top.x).toBeCloseTo(35 / 72)
    expect(top.y).toBeCloseTo(-.5)
})

test.each(['portrait','landscape','square','current'] as const)('%s tiles match the live shifted projection', shape => {
    const camera = new PerspectiveCamera(45, 1.75)
    applyLens(camera, {level:true, shift:-.23, focalMm:24})
    const {width,height} = imageSize(2560, shape, camera.aspect)
    const frame = cropFrame(width, height, camera.aspect)
    const point = new Vector3(.21,.45,-5)
    const live = point.clone().project(camera)
    let covered = 0
    for (const tile of imageTiles(width,height,512)) {
        covered += tile.width * tile.height
        frameTile(camera, frame, tile.x-96,tile.y-96,704,704)
        const local = point.clone().project(camera)
        expect((local.x+1)*352 + tile.x-96).toBeCloseTo((live.x+1)*frame.fullWidth/2-frame.x)
        expect((1-local.y)*352 + tile.y-96).toBeCloseTo((1-live.y)*frame.fullHeight/2-frame.y)
    }
    expect(covered).toBe(width*height)
})
