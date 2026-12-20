import { compareRoomFit } from '../lib/room-fit'

test('orientation and clearance both matter, including an exact fit', () => {
    const room = { width: 2, depth: 4 }
    const options = compareRoomFit(room, 3, 1, 0.5)!
    expect(options[0]).toMatchObject({ fits: false, margin: -1, side: -0.5 })
    expect(options[1]).toMatchObject({ fits: true, rotated: true, margin: 0 })
    expect(compareRoomFit(room, 3, 1, 0.51)!.every(option => !option.fits)).toBe(true)
    expect(room).toEqual({ width: 2, depth: 4 })
})

test('invalid quantities never yield a fit', () => {
    const room = { width: 2, depth: 4 }
    for (const value of [0, -1, NaN, Infinity]) expect(compareRoomFit(room, value, 1, 0)).toBeNull()
    expect(compareRoomFit(room, 1, 1, -1)).toBeNull()
})
