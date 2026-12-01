'use client'

import { ReactNode, useLayoutEffect, useRef, useState } from "react"
import { editorMenuTheme as COLOR } from "@/components/ui/editor-menu-theme"

// Shared visual shell for every hover-opened side panel (furniture list,
// presets, and GroupButton's variant grid). Uses the shared editor menu theme.
//
// This does NOT own open/close timing — pair it with useHoverFlyout.
// It only renders the box: position, background, border, shadow,
// enter/exit transform+opacity, and an optional header row.

export function FlyoutPanel({
    anchorRect,
    open,
    width = 280,
    title,
    flyoutTriggerProps,
    children,
}: {
    anchorRect: DOMRect
    open: boolean
    width?: number
    title?: string
    flyoutTriggerProps: { id: string; onMouseEnter: () => void; onMouseLeave: () => void }
    children: ReactNode
}) {
    const panel = useRef<HTMLDivElement>(null)
    const [top, setTop] = useState(12)
    useLayoutEffect(() => {
        const reposition = () => {
            const height = panel.current?.offsetHeight ?? 0
            setTop(Math.max(12, Math.min(anchorRect.top, window.innerHeight - height - 12)))
        }
        reposition()
        const observer = new ResizeObserver(reposition)
        if (panel.current) observer.observe(panel.current)
        window.addEventListener('resize', reposition)
        return () => { observer.disconnect(); window.removeEventListener('resize', reposition) }
    }, [anchorRect, open])
    return (
        <div
            ref={panel}
            {...flyoutTriggerProps}
            inert={!open}
            style={{
                position: 'fixed',
                top,
                left: anchorRect.right + 10,
                width,
                maxWidth: `calc(100vw - ${anchorRect.right + 22}px)`,
                maxHeight: 'calc(100dvh - 24px)',
                fontFamily: COLOR.font,
                background: COLOR.surface,
                border: `1px solid ${COLOR.border}`,
                borderRadius: 12,
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                boxShadow: '0 12px 32px rgba(0,0,0,0.12)',
                transformOrigin: 'top left',
                transform: `translateX(${open ? '0' : '-6px'}) scale(${open ? 1 : 0.94})`,
                opacity: open ? 1 : 0,
                pointerEvents: open ? 'auto' : 'none',
                transition: 'opacity 130ms ease, transform 130ms cubic-bezier(0.34,1.56,0.64,1)',
                zIndex: 9999,
            }}
        >
            {title && (
                <div
                    style={{
                        padding: '10px 12px',
                        flexShrink: 0,
                        borderBottom: `1px solid ${COLOR.border}`,
                        fontSize: 10,
                        fontWeight: 700,
                        letterSpacing: '0.08em',
                        color: COLOR.textMuted,
                        textTransform: 'uppercase',
                        background: COLOR.surfaceChip,
                    }}
                >
                    {title}
                </div>
            )}
            <div style={{ padding: 8, overflowY: 'auto', minHeight: 0 }}>{children}</div>
        </div>
    )
}
