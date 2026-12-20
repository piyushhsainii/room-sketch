import { creatorPose, type Pose } from '../lib/creator-path'

const first: Pose = { position: [0, 0, 4], target: [0, 0, 0] }
const last: Pose = { position: [2, 0, -4], target: [2, 0, 0] }

test('holds endpoints and hits every saved view', () => {
    const path = [first, last, first]
    expect(creatorPose(path, -1)).toEqual(first)
    expect(creatorPose(path, .5).position[2]).toBeCloseTo(-4)
    expect(creatorPose(path, 2)).toEqual(first)
    expect(creatorPose([first], .7)).toEqual(first)
    expect(() => creatorPose([], 0)).toThrow()
})

test('opposite viewpoints orbit a moving target without cutting through it', () => {
    const mid = creatorPose([first, last], .5)
    expect(mid.target).toEqual([1, 0, 0])
    expect(Math.abs(mid.position[0] - 1)).toBeCloseTo(4)
    expect(mid.position[2]).toBeCloseTo(0)
})

test('crosses the angular seam via the short arc', () => {
    const mid = creatorPose([{ ...last, position: [1, 0, -4] }, { ...last, position: [3, 0, -4] }], .5)
    expect(mid.position[2]).toBeLessThan(-4)
})
