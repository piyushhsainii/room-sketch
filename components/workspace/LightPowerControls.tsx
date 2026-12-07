import { Html } from '@react-three/drei'
import { Lightbulb } from 'lucide-react'
import { useContext } from 'react'
import type { FloorPlanState } from './lib/constants'
import { resolveLightTransform } from './lib/lights/resolveLightPosition'
import { lightIsOn, toggleLightPower } from './lib/light-power'
import { SceneLightsEnabled } from './lib/render-policy'
import { LIGHT_FIXTURE_LABELS } from './lights-constant'

export function LightPowerControls({ fp, onChange }: {
    fp: FloorPlanState
    onChange: (update: (current: FloorPlanState) => FloorPlanState) => void
}) {
    const masterEnabled = useContext(SceneLightsEnabled)
    return <>{(fp.lights ?? []).map(light => {
        const transform = resolveLightTransform(light, fp)
        const firstNode = light.type === 'string_lights' ? fp.lineNodes.find(n => n.id === light.pathNodeIds?.[0]) : undefined
        if (!transform || (light.type === 'string_lights' && !firstNode)) return null
        const [x, y, z] = firstNode ? [firstNode.x, light.heightOffset, firstNode.z] : transform.pos
        const on = lightIsOn(light)
        const label = `${LIGHT_FIXTURE_LABELS[light.type]}: ${masterEnabled ? (on ? 'turn off' : 'turn on') : 'enable scene lights to use'}`
        return <Html key={light.id} position={[x, y + (light.type === 'floor_lamp' ? 1.65 * light.scale : .3), z]}
            center zIndexRange={[9, 1]} occlude style={{ pointerEvents: 'none' }}>
            <button type="button" aria-label={label} title={label} aria-pressed={masterEnabled && on}
                disabled={!masterEnabled}
                onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
                onClick={event => {
                    event.stopPropagation()
                    onChange(current => ({ ...current, lights: current.lights.map(item => item.id === light.id ? toggleLightPower(item) : item) }))
                }}
                style={{ pointerEvents: 'auto', display: 'grid', placeItems: 'center', width: 30, height: 30,
                    borderRadius: '50%', border: `1px solid ${on && masterEnabled ? '#e6bf70' : '#aaa69d'}`,
                    color: on && masterEnabled ? '#ffe1a0' : '#dedbd5', background: 'rgba(48,44,38,.78)',
                    boxShadow: on && masterEnabled ? '0 0 14px #f7c97745' : '0 2px 8px #0002',
                    cursor: masterEnabled ? 'pointer' : 'default', opacity: masterEnabled ? 1 : .5 }}>
                <Lightbulb size={16} strokeWidth={1.7} fill={on && masterEnabled ? '#e6b85355' : 'none'} />
            </button>
        </Html>
    })}</>
}
