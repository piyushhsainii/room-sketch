// Offline build for static, indexed Blender GLBs. Preserve materials, images and UVs.
import fs from 'node:fs'
import { MeshoptSimplifier as simplifier } from 'meshoptimizer'
await simplifier.ready
const read = name => JSON.parse(fs.readFileSync('components/workspace/lib/' + name + '.json'))
const totals = [0, 0, 0]
const sizes = [0, 0, 0]
const types = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }

function reduce(file, ratio, error, level) {
  const jsonLength = file.readUInt32LE(12)
  const doc = JSON.parse(file.subarray(20, 20 + jsonLength))
  const binary = file.subarray(28 + jsonLength)
  const oldViews = doc.bufferViews
  const oldAccessors = doc.accessors
  doc.bufferViews = []
  doc.accessors = []
  const parts = []
  let offset = 0
  function append(bytes, target) {
    const index = doc.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target }) - 1
    const pad = Buffer.alloc((4 - bytes.length % 4) % 4)
    parts.push(bytes, pad)
    offset += bytes.length + pad.length
    return index
  }
  function get(index) {
    const a = oldAccessors[index], view = oldViews[a.bufferView]
    const columns = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type]
    if (view.byteStride || a.sparse || !columns) throw Error('Unsupported Blender accessor')
    return new types[a.componentType](binary.buffer, binary.byteOffset + (view.byteOffset || 0) + (a.byteOffset || 0), a.count * columns)
  }
  function save(old, array, count, target) {
    const bufferView = append(Buffer.from(array.buffer, array.byteOffset, array.byteLength), target)
    const acc = { ...old, bufferView, byteOffset: 0, count }
    if (old.min || old.max) {
      const n = array.length / count
      acc.min = Array(n).fill(Infinity)
      acc.max = Array(n).fill(-Infinity)
      array.forEach((x, i) => {
        acc.min[i % n] = Math.min(acc.min[i % n], x)
        acc.max[i % n] = Math.max(acc.max[i % n], x)
      })
    }
    return doc.accessors.push(acc) - 1
  }
  for (const image of doc.images ?? []) {
    const v = oldViews[image.bufferView], start = v.byteOffset || 0
    image.bufferView = append(binary.subarray(start, start + v.byteLength))
  }
  for (const mesh of doc.meshes) for (const p of mesh.primitives) {
    if (p.targets || doc.skins || doc.animations || (p.mode ?? 4) !== 4) throw Error('Expected static triangles')
    const source = get(p.indices), positions = get(p.attributes.POSITION)
    const original = Uint32Array.from(source)
    // Pin the six extrema to keep floor contact and exact placement bounds.
    const locks = new Uint8Array(positions.length / 3)
    for (let axis = 0; axis < 3; axis++) {
      let min = axis, max = axis
      for (let j = axis; j < positions.length; j += 3) {
        if (positions[j] < positions[min]) min = j
        if (positions[j] > positions[max]) max = j
      }
      locks[Math.floor(min / 3)] = locks[Math.floor(max / 3)] = 1
    }
    const [indices] = simplifier.simplifyWithAttributes(original, positions, 3, new Float32Array(), 0, [], locks,
      Math.min(original.length, Math.max(12, Math.floor(original.length * ratio / 3) * 3)), error, ['Permissive'])
    if (!indices.length) throw Error('Lost primitive')
    if (level === 1) totals[0] += original.length / 3
    totals[level] += indices.length / 3
    const [remap, count] = simplifier.compactMesh(indices)
    p.indices = save(oldAccessors[p.indices], source.constructor.from(indices), indices.length, 34963)
    for (const [key, index] of Object.entries(p.attributes)) {
      const attr = get(index), n = attr.length / oldAccessors[index].count
      const result = new attr.constructor(n * count)
      remap.forEach((to, from) => {
        if (to < count) result.set(attr.subarray(from * n, from * n + n), to * n)
      })
      p.attributes[key] = save(oldAccessors[index], result, count, 34962)
    }
  }
  doc.buffers = [{ byteLength: offset }]
  const json = Buffer.from(JSON.stringify(doc))
  const padded = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)])
  const header = Buffer.from(file.subarray(0, 20))
  header.writeUInt32LE(28 + padded.length + offset, 8)
  header.writeUInt32LE(padded.length, 12)
  const chunk = Buffer.alloc(8)
  chunk.writeUInt32LE(offset)
  chunk.write('BIN', 4)
  return Buffer.concat([header, padded, chunk, ...parts])
}
for (const {url} of Object.values({...read('sofas'), ...read('studio')})) {
  const file = fs.readFileSync('public' + url)
  sizes[0] += file.length
  for (const [level, quality, ratio, error] of [[1,'balanced',.56,.004],[2,'performance',.23,.016]]) {
    const result = reduce(file, ratio, error, level)
    fs.writeFileSync('public' + url.replace('.glb', '.' + quality + '.glb'), result)
    sizes[level] += result.length
  }
}
console.log({ triangles: totals, bytes: sizes })
