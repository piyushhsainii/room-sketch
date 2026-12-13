// Run after build-furniture-lods.mjs. Set BASISU_PATH to the Basis Universal CLI if it is outside PATH.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready])

const publicDir = 'public'
const lib = 'components/workspace/lib'
const manifestPath = path.join(lib, 'furniture-compression.json')
fs.mkdirSync('artifacts', { recursive: true })
const scratch = fs.mkdtempSync(path.join('artifacts', 'ktx-'))
const transcoder = path.join(publicDir, 'decoders/basis')
const basis = process.env.BASISU_PATH || 'basisu'
const images = new Map()
const lengths = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
const bytes = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }

function transcode(input, linear) {
    const key = createHash('sha256').update(input).update(String(linear)).digest('hex')
    if (images.has(key)) return images.get(key)
    const png = path.join(scratch, 'image.png')
    const ktx = path.join(scratch, 'image.ktx2')
    fs.writeFileSync(png, input)
    const args = ['-ktx2', '-mipmap', '-no_multithreading', '-file', png, '-output_file', ktx]
    if (linear) args.push('-linear', '-uastc')
    const job = spawnSync(basis, args, { encoding: 'utf8' })
    if (job.error) throw new Error('Could not start the Basis Universal CLI. Set BASISU_PATH or install basisu on PATH.', { cause: job.error })
    if (job.status !== 0) throw new Error(job.stdout + job.stderr)
    const output = fs.readFileSync(ktx)
    images.set(key, output)
    return output
}

function optimize(file) {
    const jsonLength = file.readUInt32LE(12)
    const model = JSON.parse(file.subarray(20, 20 + jsonLength))
    const binary = file.subarray(28 + jsonLength)
    const compressedExtension = 'EXT_meshopt_compression'
    const textureExtension = 'KHR_texture_basisu'
    const accessors = new Map()
    for (const accessor of model.accessors) {
        const list = accessors.get(accessor.bufferView) ?? []
        list.push(accessor)
        accessors.set(accessor.bufferView, list)
    }
    const converted = new Set()
    const fallbacks = []
    const output = []
    let offset = 0, fallbackOffset = 0
    function append(buf) {
        const position = offset
        const padding = Buffer.alloc((4 - buf.length % 4) % 4)
        output.push(buf, padding)
        offset += buf.length + padding.length
        return position
    }
    const colorTextures = new Set()
    const dataTextures = new Set()
    for (const m of model.materials ?? []) {
        for (const t of [m.pbrMetallicRoughness?.baseColorTexture, m.emissiveTexture]) if (t) colorTextures.add(t.index)
        for (const t of [m.normalTexture, m.occlusionTexture, m.pbrMetallicRoughness?.metallicRoughnessTexture]) if (t) dataTextures.add(t.index)
    }
    const imageViews = new Map((model.images ?? []).filter(i => i.mimeType === 'image/png').map(i => [i.bufferView, i]))
    const linearImages = new Set()
    const ambiguousImages = new Set()
    const colorImages = new Set()
    for (const [index, texture] of (model.textures ?? []).entries()) {
        if (!dataTextures.has(index)) colorImages.add(model.images[texture.source])
        else linearImages.add(model.images[texture.source])
        if (colorTextures.has(index) && dataTextures.has(index)) ambiguousImages.add(model.images[texture.source])
    }
    for (const image of colorImages) if (linearImages.has(image)) ambiguousImages.add(image)
    for (const [i, view] of model.bufferViews.entries()) {
        const start = view.byteOffset ?? 0
        const input = binary.subarray(start, start + view.byteLength)
        const image = imageViews.get(i)
        if (image && !ambiguousImages.has(image)) {
            const data = transcode(input, linearImages.has(image))
            // Retain original when the compressed version costs substantially more transfer.
            if (data.length <= input.length * 1.25) {
                view.byteOffset = append(data)
                view.byteLength = data.length
                image.mimeType = 'image/ktx2'
                converted.add(model.images.indexOf(image))
                continue
            }
        }
        const items = accessors.get(i)
        const accessor = items?.length === 1 ? items[0] : undefined
        const stride = view.byteStride ?? (lengths[accessor?.type] ?? 0) * (bytes[accessor?.componentType] ?? 0)
        const mode = view.target === 34963 ? 'INDICES' : view.target === 34962 ? 'ATTRIBUTES' : null
        const valid = mode === 'INDICES' ? [2, 4].includes(stride) && accessor?.count % 3 === 0
            : mode === 'ATTRIBUTES' && stride % 4 === 0 && stride > 0 && stride <= 256
        if (accessor && valid && !accessor.sparse && !accessor.byteOffset && input.length === accessor.count * stride) {
            const data = MeshoptEncoder.encodeGltfBuffer(input, accessor.count, stride, mode)
            if (data.length + 160 < input.length) {
                const verify = new Uint8Array(input.length)
                MeshoptDecoder.decodeGltfBuffer(verify, accessor.count, stride, data, mode)
                if (!Buffer.from(verify).equals(input)) throw new Error('Geometry changed during compression')
                view.extensions = { ...view.extensions, [compressedExtension]: {
                    buffer: 0, byteOffset: append(data), byteLength: data.length, byteStride: stride,
                    count: accessor.count, mode, filter: 'NONE',
                } }
                view.buffer = 1
                view.byteOffset = fallbackOffset
                fallbacks.push(i)
                fallbackOffset += Math.ceil(input.length / 4) * 4
                continue
            }
        }
        view.byteOffset = append(input)
    }
    for (const texture of model.textures ?? []) if (converted.has(texture.source)) {
        texture.extensions = { ...texture.extensions, [textureExtension]: { source: texture.source } }
        delete texture.source
    }
    const extensions = [...(fallbacks.length ? [compressedExtension] : []), ...(converted.size ? [textureExtension] : [])]
    if (!extensions.length) return { file, textures: 0 }
    model.extensionsUsed = [...new Set([...(model.extensionsUsed ?? []), ...extensions])]
    model.extensionsRequired = [...new Set([...(model.extensionsRequired ?? []), ...extensions])]
    model.buffers = [{ byteLength: offset }]
    if (fallbacks.length) model.buffers.push({ byteLength: fallbackOffset, extensions: { [compressedExtension]: { fallback: true } } })
    const json = Buffer.from(JSON.stringify(model))
    const padded = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)])
    const header = Buffer.from(file.subarray(0, 20))
    header.writeUInt32LE(28 + padded.length + offset, 8)
    header.writeUInt32LE(padded.length, 12)
    const chunk = Buffer.alloc(8)
    chunk.writeUInt32LE(offset)
    chunk.write('BIN', 4)
    return { file: Buffer.concat([header, padded, chunk, ...output]), textures: converted.size }
}
try {
    const manifest = {}
    const read = name => JSON.parse(fs.readFileSync(path.join(lib, name + '.json')))
    let originalBytes = 0, servedBytes = 0, textures = 0
    for (const { url } of Object.values({ ...read('studio'), ...read('sofas') })) {
        for (const suffix of ['.glb', '.balanced.glb', '.performance.glb']) {
            const source = url.replace(/\.glb$/, suffix)
            const original = fs.readFileSync(publicDir + source)
            const result = optimize(original)
            originalBytes += original.length
            if (result.file === original || result.file.length >= original.length) {
                servedBytes += original.length
                continue
            }
            const compressed = source.replace(/\.glb$/, '.compressed.glb')
            fs.writeFileSync(publicDir + compressed, result.file)
            manifest[source] = { url: compressed, ktx2: result.textures > 0 }
            servedBytes += result.file.length
            textures += result.textures
        }
    }
    fs.mkdirSync(transcoder, { recursive: true })
    for (const file of ['basis_transcoder.js', 'basis_transcoder.wasm', 'README.md']) {
        fs.copyFileSync(path.join('node_modules/three/examples/jsm/libs/basis', file), path.join(transcoder, file))
    }
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
    console.log({ variants: Object.keys(manifest).length, originalBytes, servedBytes, textures })
} finally {
    for (const file of fs.readdirSync(scratch)) fs.unlinkSync(path.join(scratch, file))
    fs.rmdirSync(scratch)
}
