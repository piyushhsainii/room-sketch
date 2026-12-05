/* eslint-disable react-hooks/immutability -- R3F's Three renderer is an imperative engine; these flags are renderer-owned, not React state. */
import { useLayoutEffect, useRef, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {useSceneAssetProgress} from './lib/scene-asset-progress'

/** Camera movement does not change static shadow maps. Refresh after edits,
 * asset loads and short door transitions; interactive editing stays dynamic. */
export function SceneShadowCache({ revision, lightingRevision, transforming }: { revision: unknown; lightingRevision?:unknown; transforming: RefObject<boolean> }) {
    const { gl, invalidate } = useThree()
    const {loaded}=useSceneAssetProgress()
    const warmUntil = useRef(0)
    useLayoutEffect(() => {
        warmUntil.current = performance.now() + 1200
        gl.shadowMap.needsUpdate = true
        invalidate()
    }, [revision, loaded, gl, invalidate])
    useLayoutEffect(() => {
        // Sun/time changes invalidate the map once; they do not start a 1.2 s shadow-render loop.
        gl.shadowMap.needsUpdate=true
        invalidate()
    }, [lightingRevision,gl,invalidate])
    useLayoutEffect(() => {
        const previous = gl.shadowMap.autoUpdate
        return () => { gl.shadowMap.autoUpdate = previous }
    }, [gl])
    useFrame(state => {
        const updating = transforming.current || performance.now() < warmUntil.current
        if (gl.shadowMap.autoUpdate && !updating) gl.shadowMap.needsUpdate = true
        gl.shadowMap.autoUpdate = updating
        if (updating && state.frameloop === 'demand') invalidate()
    })
    return null
}
