// Periodic value noise for CPU texture baking. Reuse one interpolated row
// per octave, even for a full wall. The lattice wraps at both UV seams.
export function finishNoise(size: number, columns: number, rows: number, seed: number) {
    const grid = new Float32Array(columns * rows)
    for (let i = 0; i < grid.length; i++) {
        seed ^= seed << 13
        seed ^= seed >>> 17
        seed ^= seed << 5
        grid[i] = seed / 2147483648
    }
    const line = new Float32Array(size)
    const smooth = (t: number) => t * t * (3 - 2 * t)
    return (y: number) => {
        const v = y * rows / size
        const top = Math.floor(v) % rows
        const bottom = (top + 1) % rows
        const mix = smooth(v - Math.floor(v))
        const sample = (col: number) =>
            grid[top * columns + col] * (1 - mix) + grid[bottom * columns + col] * mix
        for (let col = 0; col < columns; col++) {
            const start = sample(col)
            const delta = sample((col + 1) % columns) - start
            const width = size / columns
            for (let x = Math.ceil(col * width); x < (col + 1) * width; x++) {
                line[x] = start + delta * smooth(x / width - col)
            }
        }
        return line
    }
}
