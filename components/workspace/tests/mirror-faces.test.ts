import { BoxGeometry, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three'
import { mirrorSelector } from '../lib/mirror-faces'
import { referenceFurnitureTemplate } from '../lib/reference-furniture'
import { glassMat } from '../windows/materials'

test('a small change in projected area keeps the current mirror until another clearly dominates', () => {
    const select = mirrorSelector(), output = new Matrix4()
    const camera = new PerspectiveCamera(60, 1, .01, 100)
    const a = new Mesh(new BoxGeometry(1, 1, .01), new MeshStandardMaterial())
    const b = a.clone()
    const faces = new Set([a, b])
    a.position.z = -2
    b.position.z = -2.1
    expect(select(faces, camera, output)).toBe(a)
    b.position.z = -1.95
    expect(select(faces, camera, output)).toBe(a)
    b.position.z = -1.5
    expect(select(faces, camera, output)).toBe(b)
})

test('one reflection goes to the larger visible surface and respects inspection/LOD visibility', () => {
    const select = mirrorSelector(), output = new Matrix4()
    const camera = new PerspectiveCamera(60, 1, .01, 100)
    const near = new Mesh(new BoxGeometry(1, 1, .01), new MeshStandardMaterial())
    const far = new Mesh(near.geometry, new MeshStandardMaterial())
    near.position.z = -2
    far.position.z = -4
    const faces = new Set([far, near])
    expect(select(faces, camera, output)).toBe(near)
    near.visible = false
    expect(select(faces, camera, output)).toBe(far)
    far.material.transparent = true
    expect(select(faces, camera, output)).toBeUndefined()
    far.material.transparent = false
    far.rotation.y = Math.PI
    expect(select(faces, camera, output)).toBeUndefined()
    far.rotation.y = 0
    for (const [x, z] of [[15, -4], [0, -16], [0, 2]]) {
        far.position.set(x, 0, z)
        expect(select(faces, camera, output)).toBeUndefined()
    }
})

test.each(['mirror', 'dressing_table'])('%s has a front-facing reflection even under nonuniform fitting', type => {
    const template = referenceFurnitureTemplate(type).clone()
    template.scale.set(.8, 1, .25)
    const faces = new Set<Mesh>()
    template.traverse(node => {
        if (node instanceof Mesh && node.material.name === 'mirror') faces.add(node)
    })
    expect(faces.size).toBe(1)
    const camera = new PerspectiveCamera(60, 1, .01, 100)
    camera.position.set(0, 1, -2)
    camera.lookAt(0, 1, 0)
    const output = new Matrix4()
    expect(mirrorSelector()(faces, camera, output)).toBe([...faces][0])
    const normal = new Vector3().setFromMatrixColumn(output, 2)
    expect(normal.z).toBeLessThan(-.98)
    expect(normal.dot(new Vector3().setFromMatrixColumn(output, 1))).toBeCloseTo(0)
})

test('a mounted mirror keeps a unit arched reflection and leaves the easel intact', () => {
    const mounted = referenceFurnitureTemplate('mirror', true)
    expect(mounted).not.toBe(referenceFurnitureTemplate('mirror'))
    expect(mounted.children).toHaveLength(2)
    const face = mounted.children.find(child => child.userData.archedMirror) as Mesh
    const camera = new PerspectiveCamera(60, 1, .01, 100)
    camera.position.set(0, .5, -2)
    camera.lookAt(0, .5, 0)
    const transform = new Matrix4()
    expect(mirrorSelector()(new Set([face]), camera, transform)).toBe(face)
    expect(face.geometry.boundingBox!.getSize(new Vector3()).toArray()).toEqual([1, 1, 0])
    const p = face.geometry.attributes.position
    for (let i = 0; i < p.count; i++) {
        if (p.getY(i) > 0) expect(Math.hypot(p.getX(i), p.getY(i))).toBeCloseTo(.5, 5)
    }
})

test('enhanced windows stay outside the transmission queue until path tracing', () => {
    const pane = glassMat(1, 'clear', true).props
    expect(pane.transmission).toBeUndefined()
    expect(pane.userData.pathTracingGlass).toMatchObject({ opacity: 1, transmission: .97 })
    expect(pane.roughness).toBeLessThan(glassMat().props.roughness)
    expect(glassMat(.4, 'frosted', true).props.userData.pathTracingGlass.opacity).toBe(.4)
    expect(glassMat().props.userData.pathTracingGlass).toBeUndefined()
})
