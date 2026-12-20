'use client'

import { useRef, type ComponentProps, type CSSProperties, type PointerEvent } from 'react'

function percentage(value: number, min: number, max: number) {
    return `${Math.max(0, Math.min(100, 100 * (value - min) / Math.max(.00001, max - min)))}%`
}

export function VelocityRange(props: ComponentProps<'input'>) {
    const last = useRef<{ x: number; time: number } | null>(null)
    const min = Number(props.min ?? 0), max = Number(props.max ?? 100)
    const value = Number(props.value ?? props.defaultValue ?? (min + max) / 2)
    const style = {
        ...props.style,
        '--range-fill': percentage(value, min, max),
        '--range-accent': props.style?.accentColor,
    } as CSSProperties
    function reset(event: PointerEvent<HTMLInputElement>) {
        last.current = null
        event.currentTarget.style.setProperty('--range-tilt', '0deg')
        event.currentTarget.style.setProperty('--range-stretch', '1')
    }
    return <input {...props} type="range" className={`${props.className ?? ''} velocity-range`} style={style}
        onInput={event => {
            event.currentTarget.style.setProperty('--range-fill', percentage(event.currentTarget.valueAsNumber, min, max))
            props.onInput?.(event)
        }}
        onPointerDown={event => {
            last.current = { x: event.clientX, time: event.timeStamp }
            props.onPointerDown?.(event)
        }}
        onPointerMove={event => {
            const previous = last.current
            if (previous && event.buttons) {
                const velocity = (event.clientX - previous.x) / Math.max(8, event.timeStamp - previous.time)
                event.currentTarget.style.setProperty('--range-tilt', `${Math.max(-14, Math.min(14, velocity * 8))}deg`)
                event.currentTarget.style.setProperty('--range-stretch', String(1 + Math.min(.25, Math.abs(velocity) * .16)))
                last.current = { x: event.clientX, time: event.timeStamp }
            }
            props.onPointerMove?.(event)
        }}
        onPointerUp={event => { reset(event); props.onPointerUp?.(event) }}
        onPointerCancel={event => { reset(event); props.onPointerCancel?.(event) }}
        onPointerLeave={event => { reset(event); props.onPointerLeave?.(event) }}
        onLostPointerCapture={event => { reset(event); props.onLostPointerCapture?.(event) }} />
}
