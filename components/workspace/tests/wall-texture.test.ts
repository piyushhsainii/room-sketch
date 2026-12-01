import * as THREE from 'three'
import { wallTextureFaceSize } from '../lib/wall-texture'

jest.mock('react', () => ({
    ...jest.requireActual('react'),
    useMemo: (factory: () => unknown) => factory(),
}))
jest.mock('../texture/textureLoader', () => ({
    useTextureMaterialProps: jest.fn(() => ({ textures: {} })),
}))

import { RealTextureWallMat, WallMat } from '../objects/wallmat'
import { WALL_MAT_DEFS } from '../lib/constants'
import { useTextureMaterialProps } from '../texture/textureLoader'

test.each([
    [0.18, 2.7, 0.15], // narrow pillar between openings
    [4, 2.7, 0.15], // wall along X
    [0.15, 2.7, 4], // wall along Z
    [3, 0.35, 0.15], // header
])('texture density matches physical dimensions on all faces of %s × %s × %s', (w, h, d) => {
    const geometry = new THREE.BoxGeometry(w, h, d)
    const position = geometry.getAttribute('position')
    const uv = geometry.getAttribute('uv')
    for (let face = 0; face < 6; face++) {
        const [uSize, vSize] = wallTextureFaceSize(w, h, d, `material-${face}`)
        const start = face * 4
        // BoxGeometry's first edge runs along U, its next row along V.
        const p = (index: number) => new THREE.Vector3().fromBufferAttribute(position, index)
        const uDensity = Math.abs(uv.getX(start + 1) - uv.getX(start)) * uSize / p(start + 1).distanceTo(p(start))
        const vDensity = Math.abs(uv.getY(start + 2) - uv.getY(start)) * vSize / p(start + 2).distanceTo(p(start))
        expect(uDensity).toBeCloseTo(1)
        expect(vDensity).toBeCloseTo(1)
    }
    geometry.dispose()
})

test.each(['material-0', 'material-2', 'material-4'])('brick maps allow fractional tiles on a pillar %s', attach => {
    const material = WallMat({ mat: 'brick-red', width: 0.18, height: 2.7, depth: 0.15, attach })
    expect(material.type).toBe(RealTextureWallMat)
    const props = material.props as Parameters<typeof RealTextureWallMat>[0]
    RealTextureWallMat(props)
    const [w, h] = wallTextureFaceSize(0.18, 2.7, 0.15, attach)
    const scale = WALL_MAT_DEFS['brick-red'].repeatScale
    expect(useTextureMaterialProps).toHaveBeenLastCalledWith(
        expect.objectContaining({ map: WALL_MAT_DEFS['brick-red'].textureUrl }), w * scale, h * scale,
    )
    expect(w * scale).toBeLessThan(1)
})
