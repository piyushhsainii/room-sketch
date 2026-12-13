import { useGLTF } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import type { WebGLRenderer } from 'three'
import type { KTX2Loader } from 'three-stdlib'
import { furnitureCompression, furnitureTextureDecoder } from './furniture-compression'

const decoders = new WeakMap<WebGLRenderer, KTX2Loader>()

export function useFurnitureGLTF(source: string) {
    const renderer = useThree(state => state.gl)
    const variant = furnitureCompression(source)
    const url = variant?.url ?? source
    const result = useGLTF(url, true, true, variant?.ktx2 ? loader => {
        let decoder = decoders.get(renderer)
        if (!decoder) {
            decoder = furnitureTextureDecoder(renderer)
            decoders.set(renderer, decoder)
        }
        loader.setKTX2Loader(decoder)
    } : undefined)
    return { ...result, url }
}
