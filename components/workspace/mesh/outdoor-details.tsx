import type { ReactNode } from 'react'
import { FloorMat } from '../objects/floormat'
import type { FloorMaterial } from '../lib/constants'
import { outdoorFootprint, type PlacedOutdoorObject } from '../lib/outdoor-constants'

type Vector = [number, number, number]
const metal = '#363C38'
const timber = '#90664B'

function Box({ size, at, color, rotate, children, polygonOffsetUnits = 0 }: {
    size: Vector; at: Vector; color: string; rotate?: Vector; children?: ReactNode; polygonOffsetUnits?: number
}) {
    return <mesh position={at} rotation={rotate} castShadow receiveShadow>
        <boxGeometry args={size} />
        {children ?? <meshStandardMaterial color={color} roughness={0.8}
            polygonOffset={polygonOffsetUnits !== 0} polygonOffsetUnits={polygonOffsetUnits} />}
    </mesh>
}

export function OutdoorDetails({ object, surfaceOffset }: { object: PlacedOutdoorObject; surfaceOffset: number }) {
    const { w, d } = outdoorFootprint(object)
    const color = object.color
    switch (object.type) {
        case 'terrace':
        case 'landscape_tile':
            return <Box at={[0, 0.01, 0]} size={[w, 0.025, d]}
                color={color ?? (object.type === 'terrace' ? '#A78C6F' : '#78896B')} polygonOffsetUnits={surfaceOffset}>
                <FloorMat mat={(object.materialId ?? (object.type === 'terrace' ? 'pave-stone' : 'grass')) as FloorMaterial}
                    width={w} depth={d} tint={color} polygonOffsetUnits={surfaceOffset} />
            </Box>
        case 'patio_set':
            return <>
                <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
                    <cylinderGeometry args={[Math.min(w, d) * 0.23, Math.min(w, d) * 0.23, 0.055, 24]} />
                    <meshStandardMaterial color={color ?? timber} roughness={0.75} />
                </mesh>
                <Box at={[0, 0.35, 0]} size={[0.075, 0.7, 0.075]} color={metal} />
                {[-1, 1].map(side => <group key={side} position={[side * (w / 2 - 0.26), 0, 0]} rotation={[0, side * Math.PI / 2, 0]}>
                    <Box at={[0, 0.43, 0]} size={[0.45, 0.055, 0.46]} color={color ?? timber} />
                    <Box at={[0, 0.62, 0.19]} size={[0.45, 0.4, 0.065]} color={color ?? timber} />
                    {[-0.17, 0.17].map(x => <Box key={x} at={[x, 0.21, 0]} size={[0.045, 0.42, 0.39]} color={metal} />)}
                </group>)}
            </>
        case 'planter':
            return <>
                <Box at={[0, 0.21, 0]} size={[w, 0.42, d]} color={color ?? '#946B56'} />
                <Box at={[0, .424, 0]} size={[w * .88, .012, d * .88]} color="#4D3C30" />
                {[-1, 0, 1].map(i => <mesh key={i} position={[i * w / 5, 0.52 + (i === 0 ? 0.1 : 0), 0]}
                    scale={[w * 0.3, 0.24, d * 0.34]} castShadow>
                    <icosahedronGeometry args={[1, 1]} /><meshStandardMaterial color={i ? '#506849' : '#657B54'} roughness={1} />
                </mesh>)}
            </>
        case 'outdoor_string_lights': {
            const bulbs = Math.min(24, Math.max(4, Math.ceil(w / 0.43)))
            return <>
                {[-1, 1].map(side => <Box key={side} at={[side * w / 2, 1.25, 0]} size={[0.07, 2.5, 0.07]} color={metal} />)}
                <Box at={[0, 2.48, 0]} size={[w, 0.016, 0.016]} color={metal} />
                {Array.from({ length: bulbs }, (_, index) => <mesh key={index} position={[(index + 0.5) * w / bulbs - w / 2, 2.44, 0]}>
                    <sphereGeometry args={[0.037, 8, 6]} /><meshStandardMaterial color="#FFE1A5" emissive="#FFA34C" emissiveIntensity={0.75} />
                </mesh>)}
            </>
        }
        case 'bollard':
            return <Box at={[0, 0.45, 0]} size={[w, 0.9, d]} color={color ?? metal} />
        case 'outdoor_railing':
            return <>
                {[-0.46, 0, 0.46].map(x => <Box key={x} at={[x * w, 0.49, 0]} size={[0.055, 0.98, d]} color={color ?? metal} />)}
                {[0.42, 0.95].map(y => <Box key={y} at={[0, y, 0]} size={[w, 0.05, d]} color={color ?? metal} />)}
            </>
        case 'awning':
            return <>
                <Box at={[0, -0.12, 0]} size={[w, 0.035, d]} rotate={[0.18, 0, 0]} color={color ?? '#435943'} />
                <Box at={[0, -0.27, d / 2 - 0.02]} size={[w, 0.16, 0.035]} color={color ?? '#435943'} />
            </>
        case 'sandwich_board':
            return <>
                {[-1, 1].map(side => <Box key={side} at={[0, 0.46, side * d * 0.24]} size={[w, 0.86, 0.04]} rotate={[side * -0.22, 0, 0]} color={color ?? '#343A34'} />)}
                {[0.57, 0.47, 0.37].map((y, i) => <Box key={y} at={[0, y, d * 0.24 + (0.46 - y) * 0.223 + 0.027]} size={[w * (0.65 - i * 0.1), 0.018, 0.011]} color="#EEE5CB" />)}
            </>
        default:
            return null
    }
}
