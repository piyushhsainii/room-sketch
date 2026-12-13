import { KTX2Loader } from 'three-stdlib'
import type { WebGLRenderer } from 'three'
import compressed from './furniture-compression.json'

const variants: Readonly<Record<string, { url: string; ktx2: boolean }>> = compressed

export function furnitureCompression(source: string) {
    return variants[source]
}

export function furnitureTextureDecoder(renderer: WebGLRenderer) {
    return new KTX2Loader()
        .setTranscoderPath('/decoders/basis/')
        .setWorkerLimit(1)
        .detectSupport(renderer)
}
