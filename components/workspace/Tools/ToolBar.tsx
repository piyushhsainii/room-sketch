'use client'

import { useState } from "react"
import { EditorTool, ToolGroup } from "../lib/constants"
import { OUTDOOR_OBJECT_TYPES } from '../lib/outdoor-constants'
import { GroupButton } from "./GroupComponent"

import { editorMenuTheme as CLAY } from '@/components/ui/editor-menu-theme'

export function Toolbar({
    tool,
    setTool,
    orientation = 'vertical',
    registerAnchor,
    toolGroups,
}: {
    tool: EditorTool
    setTool: (t: EditorTool) => void
    orientation?: 'vertical' | 'horizontal'
    registerAnchor?: (groupId: string, el: HTMLDivElement | null) => void
    toolGroups: ToolGroup[]
}) {
    const [lastUsed, setLastUsed] = useState<Record<string, EditorTool>>({})
    const handleSelect = (groupId: string, leafId: EditorTool) => {
        setLastUsed(prev => ({ ...prev, [groupId]: leafId }))
        setTool(leafId)
    }

    return (
        <div
            className="ra-toolbar"
            style={{
                position: 'relative',
                display: 'flex',
                flexDirection: orientation === 'vertical' ? 'column' : 'row',
                gap: 4,
                padding: 6,
                width: orientation === 'vertical' ? 64 : undefined, minHeight: 0, flexShrink: 1,
                borderRadius: 0,
                background: 'transparent',
                boxShadow: 'none',
                fontFamily: CLAY.font,
                // Keep scrolling inside the rail without clipping an outer shadow.
                maxHeight: orientation === 'vertical' ? 'calc(100vh - 140px)' : undefined,
                maxWidth: orientation === 'horizontal' ? 'calc(100vw - 140px)' : undefined,
                overflowY: orientation === 'vertical' ? 'auto' : 'visible',
                overflowX: orientation === 'horizontal' ? 'auto' : 'visible',
                scrollbarWidth: 'none', // Firefox
                msOverflowStyle: 'none', // old Edge/IE
            }}
        >
            {toolGroups.map(group => (
                <div key={group.id} style={{ position: 'relative', zIndex: 1 }} ref={el => registerAnchor?.(group.id, el)}>
                    <GroupButton
                        group={group}
                        activeTool={tool}
                        lastUsed={lastUsed}
                        onSelect={(leafId) => handleSelect(group.id, leafId)}
                    />
                </div>
            ))}
        </div>
    )
}


export const DOOR_WINDOW_CURSOR = 'cell'

export const TOOL_CURSORS: Record<EditorTool, string> = {
    ...Object.fromEntries(OUTDOOR_OBJECT_TYPES.map(type => [`outdoor-${type}`, 'crosshair'])) as Record<`outdoor-${typeof OUTDOOR_OBJECT_TYPES[number]}`, string>,
    select: 'default',
    pan: 'grab',
    room: 'crosshair',
    pencil: 'crosshair',
    line: 'crosshair',
    bend: 'crosshair',
    'door-swing-single': DOOR_WINDOW_CURSOR,
    'door-swing-double': DOOR_WINDOW_CURSOR,
    'door-sliding': DOOR_WINDOW_CURSOR,
    'door-sliding-panorama': DOOR_WINDOW_CURSOR,   // NEW — 4-panel telescoping slider
    'door-pocket': DOOR_WINDOW_CURSOR,
    'door-folding': DOOR_WINDOW_CURSOR,
    'door-garage': DOOR_WINDOW_CURSOR,
    'window-fixed': DOOR_WINDOW_CURSOR,
    'window-storefront': DOOR_WINDOW_CURSOR,
    'window-sliding': DOOR_WINDOW_CURSOR,
    'window-casement': DOOR_WINDOW_CURSOR,
    'window-bay': DOOR_WINDOW_CURSOR,
    'window-skylight': DOOR_WINDOW_CURSOR,
    'opening-archway': DOOR_WINDOW_CURSOR,
    'opening-passage': DOOR_WINDOW_CURSOR,
    'railing-partial': DOOR_WINDOW_CURSOR,
    'stairs-straight': 'crosshair',
    'stairs-l': 'crosshair',
    'stairs-u': 'crosshair',
    'stairs-spiral': 'crosshair',
    'stairs-ramp': 'crosshair',
    elevator: 'crosshair',
    delete: 'not-allowed',
    annotate: 'crosshair',
    furniture: 'copy',
    'wall-decor-led': DOOR_WINDOW_CURSOR,
    'wall-decor-pvc': DOOR_WINDOW_CURSOR,
    'wall-decor-painting': DOOR_WINDOW_CURSOR,
    'wall-decor-sign': DOOR_WINDOW_CURSOR,
    'outdoor-sidewalk': 'crosshair',
    'outdoor-patio_umbrella': 'crosshair',
    'light-ceiling-pendant': 'default',
    'light-ceiling-recessed': 'default',
    'light-floor-lamp': 'default',
    'light-wall-sconce': 'default',
    'light-wall-tube': 'default',
    'light-wall-globe': 'default',
    'outdoor-crosswalk': 'crosshair',
    'outdoor-dustbin': 'crosshair',
    'outdoor-bench': 'crosshair',
    'outdoor-mailbox': 'crosshair',
    'light-track': 'default',
    'light-chandelier': 'default',
    'light-shelf-strip': DOOR_WINDOW_CURSOR,
    'light-spotlight': 'default',
    'light-string': 'crosshair',
    'light-outdoor-bollard': 'default',
    led_tv: 'default',
    presets: 'default',           // NEW — opens a panel, doesn't draw on canvas
    'template-place': 'copy',     // NEW — armed placement, mirrors 'furniture' behavior
}
