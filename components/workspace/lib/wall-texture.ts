/** UV axes used by Three.js BoxGeometry's six material slots. */
export function wallTextureFaceSize(
    width: number, height: number, depth: number, attach: string,
): [number, number] {
    switch (attach) {
        case 'material-0':
        case 'material-1': return [depth, height]
        case 'material-2':
        case 'material-3': return [width, depth]
        default: return [width, height]
    }
}
