/* eslint-disable react-hooks/immutability -- Shadow-map flags belong to Three's imperative renderer. */
import { useLayoutEffect, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {useSceneAssetProgress} from './lib/scene-asset-progress'
import { dirtyShadowScene, forgetShadowScene } from './lib/sun-shadow-cache'

/** Refresh static shadows once per committed edit, never continuously during orbit. */
export function SceneShadowCache({ revision, lightingRevision, transforming }: { revision: unknown; lightingRevision?: unknown; transforming: RefObject<boolean> }) {
    const gl = useThree(state => state.gl)
    const scene = useThree(state => state.scene)
    const invalidate = useThree(state => state.invalidate)
    const {loaded} = useSceneAssetProgress()
    useLayoutEffect(() => {
        const previous = gl.shadowMap.autoUpdate
        gl.shadowMap.autoUpdate = false
        return () => {
            gl.shadowMap.autoUpdate = previous
            forgetShadowScene(scene)
        }
    }, [gl, scene])
    useLayoutEffect(() => {
        dirtyShadowScene(scene)
        gl.shadowMap.needsUpdate = true
        invalidate()
    }, [revision, lightingRevision, loaded, gl, scene, invalidate])
    useFrame(() => {
        if (!transforming.current) return
        dirtyShadowScene(scene)
        gl.shadowMap.needsUpdate = true
        invalidate()
    })
    return null
}
