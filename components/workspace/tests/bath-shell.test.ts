import { Box3, Vector3 } from 'three'
import { bathDistance, bathShell, bathTowel } from '../lib/bath-shell'
import { referenceFurnitureTemplate } from '../lib/reference-furniture'

test('rounded section has a signed interior, rim and exterior', () => {
    expect(bathDistance(0,0,1,.5,.4)).toBeLessThan(0)
    expect(bathDistance(0,.5,1,.5,.4)).toBeCloseTo(0)
    expect(bathDistance(1,.5,1,.5,.4)).toBeGreaterThan(0)
})

test('the porcelain shell is closed, with a recessed floor facing up', () => {
    const shell=bathShell()
    const edges=new Map<string,number>()
    const indices=shell.index!.array
    for(let i=0;i<indices.length;i+=3) {
        for(let k=0;k<3;k++) {
            const a=indices[i+k], b=indices[i+(k+1)%3]
            const key=[Math.min(a,b),Math.max(a,b)].join(',')
            edges.set(key,(edges.get(key)??0)+1)
        }
    }
    expect(new Set(edges.values())).toEqual(new Set([2]))
    const normal=shell.attributes.normal
    expect(normal.getY(normal.count-1)).toBeCloseTo(1)
    expect(normal.getY(normal.count-2)).toBeCloseTo(-1)
    for (const mesh of [shell,bathTowel()]) {
        expect(mesh.attributes.normal.array.every(Number.isFinite)).toBe(true)
        mesh.dispose()
    }
})

test('the fitted template retains its authored height and floor contact',()=>{
    const box=new Box3().setFromObject(referenceFurnitureTemplate('bathtub'))
    expect(box.min.y).toBeCloseTo(0)
    expect(box.getSize(new Vector3()).y).toBeCloseTo(.692,3)
})
