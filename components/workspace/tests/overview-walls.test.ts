import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Texture, Vector3, type WebGLRenderer } from 'three'
import { createEffects } from '../lib/preview-effects'
import { visualDefaults } from '../hooks/useVisualSettings'
import { overviewWalls } from '../lib/overview-walls'
import { dirtyShadowScene } from '../lib/sun-shadow-cache'
import { windowProfile } from '../windows/profile'

test('matching frame profiles follow sash transforms and restore visibility even on failure', () => {
    const scene = new Scene()
    const frames = [1,1,2].map(width => new Mesh(windowProfile(width,1,.04,.05),new MeshStandardMaterial()))
    scene.add(...frames)
    dirtyShadowScene(scene)
    const cache = overviewWalls(scene)
    for (const x of [1, 1.4]) {
        frames[1].position.x = x
        expect(() => cache.draw(() => {
            const batch = scene.children[3] as InstancedMesh
            expect(batch.count).toBe(2)
            expect(frames.map(f=>f.visible)).toEqual([false,false,true])
            const matrix = new Matrix4()
            batch.getMatrixAt(1,matrix)
            expect(matrix.elements[12]).toBeCloseTo(x)
            throw Error('interrupted')
        })).toThrow('interrupted')
        expect(frames.every(f=>f.visible)).toBe(true)
        expect(scene.children).toHaveLength(3)
    }
    cache.dispose()
})

function building() {
    const scene = new Scene(), floor = new Group()
    scene.add(floor)
    floor.position.y = 3.2
    const walls = [0, 1, 2].map(i => {
        const materials = Array.from({length:6}, () => new MeshStandardMaterial())
        materials[5].map = new Texture()
        const wall = new Mesh(new BoxGeometry(2,3,.1), materials)
        wall.userData.walkBlocker = true
        wall.position.x = i*4
        wall.castShadow = true
        floor.add(wall)
        return wall
    })
    dirtyShadowScene(scene)
    return {scene, floor, walls, cache:overviewWalls(scene)}
}

test('fully batched leaf walls skip traversal and restore after errors without hiding attachments', () => {
    const {walls,cache} = building()
    for (const wall of walls) wall.material[5].map = null
    walls[1].add(new Group())
    const originals = walls.map(wall => wall.material)
    for (let draw=0;draw<2;draw++) {
        expect(() => cache.draw(() => {
            expect(walls.map(wall=>wall.visible)).toEqual([false,true,false])
            throw Error('interrupted')
        })).toThrow('interrupted')
        walls.forEach((wall,i) => {
            expect(wall.visible).toBe(true)
            expect(wall.material).toBe(originals[i])
        })
    }
    cache.dispose()
})

test('camera motion reuses instance matrices while floor movement uploads new ones', () => {
    const {scene, floor, cache} = building()
    const versions: number[] = []
    const sample = () => cache.draw(() => {
        versions.push((scene.children[1] as InstancedMesh).instanceMatrix.version)
    })
    sample()
    sample()
    floor.position.y += .5
    sample()
    expect(versions).toEqual([1,1,2])
    cache.dispose()
})

test('translated boxes, custom shadows and mirrored scales retain their own geometry', () => {
    const scene = new Scene()
    const objects = Array.from({length:5}, () => new Mesh(new BoxGeometry(),new MeshStandardMaterial()))
    objects[2].geometry.translate(.3,0,0)
    objects[3].customDepthMaterial = new MeshStandardMaterial()
    objects[4].scale.x = -1
    scene.add(...objects)
    dirtyShadowScene(scene)
    const cache = overviewWalls(scene)
    cache.draw(() => {
        expect(objects.map(o=>o.visible)).toEqual([false,false,true,true,true])
        expect((scene.children[5] as InstancedMesh).count).toBe(2)
    })
    cache.dispose()
})

test('only paint is shared and original texture slots and scene survive draw errors', () => {
    const {scene,walls,cache} = building()
    const original = walls.map(w => w.material)
    expect(() => cache.draw(() => {
        const batch = scene.children[1] as InstancedMesh
        expect(batch.count).toBe(3)
        expect(batch.castShadow).toBe(true)
        const matrix = new Matrix4()
        batch.getMatrixAt(1,matrix)
        const corner = new Vector3(.5,.5,.5).applyMatrix4(matrix)
        expect(corner.x).toBe(5)
        expect(corner.y).toBeCloseTo(4.7)
        walls.forEach((wall,i) => {
            expect(wall.material[0].visible).toBe(false)
            expect(wall.material[5]).toBe(original[i][5])
        })
        throw Error('lost context')
    })).toThrow('lost context')
    expect(scene.children).toHaveLength(1)
    walls.forEach((wall,i) => expect(wall.material).toBe(original[i]))
    cache.dispose()
})

test('hidden floors, color changes and glass cannot leak into the paint batch', () => {
    const {scene,walls,floor,cache} = building()
    cache.draw(() => expect(scene.children).toHaveLength(2))
    floor.visible = false
    cache.draw(() => expect(scene.children).toHaveLength(1))
    floor.visible = true
    walls[1].material[0].color.set('red')
    walls[2].material[1].transparent = true
    dirtyShadowScene(scene)
    cache.draw(() => expect(scene.children).toHaveLength(1))
    cache.dispose()
})

test('only multi-floor motion batches, settled frames and capture keep the original meshes', () => {
    const {scene,cache} = building()
    cache.dispose()
    const frames: boolean[] = []
    const gl = {
        getRenderTarget: () => null,
        setRenderTarget: () => {},
        getDrawingBufferSize: () => ({x:1920,y:1080}),
        render: (world: Scene) => {
            if (world === scene) frames.push(world.children.some(child => child instanceof InstancedMesh))
        },
        toneMappingExposure: 1,
    } as unknown as WebGLRenderer
    const pipeline = createEffects(gl,scene,false)
    const camera = new PerspectiveCamera()
    const draw = (moving:boolean, capture=false, multi=true) =>
        pipeline.render(camera,visualDefaults,moving,()=>false,capture,multi)
    draw(true)
    draw(true,true)
    draw(false)
    draw(true,false,false)
    expect(frames).toEqual([true,false,false,false])
    pipeline.dispose()
})
