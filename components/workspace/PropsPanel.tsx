import { VelocityRange } from "@/components/ui/VelocityRange"
import { FurnitureInspector } from './FurnitureFinish'
import { curtainIsOpen, isCurtain } from './lib/curtain-placement'
import materialNames from './lib/furniture-authored-materials.json'
import { furnitureSurface, FURNITURE_SURFACES } from './lib/furniture-surface'
import { toggleLightPower } from './lib/light-power'
import { applyShapeExteriorMaterial, deriveClosedPolygons, getSegmentOpeningWorldPos, segmentsForShape, snapFurniture, snapM, uid } from "@/lib/helpers"
import { THEME } from "./FloorPlanEditor"
import type { RoomSceneConfig, SceneConfig } from "./lib/scene-config"
import { ClosedShape, EditorOpening, EditorRoom, FloorMaterial, FloorPlanState, LineNode, LineSegment, MATERIAL_REGISTRY, OPENING_VARIANT_LABELS, STAIRS_LABELS, supportsFurnitureTexture, WALL_DECOR_LABELS, WallMaterial } from "./lib/constants"
import { getMaterialsFor } from "./texture/universalMaterials"
import { MaterialTexturePicker } from "./texture/MaterialPicker"
import { positionedOutdoorObjects } from './lib/outdoor-anchors'
import { OUTDOOR_OBJECT_LABELS, OUTDOOR_OBJECT_TYPES, outdoorFootprint, PlacedOutdoorObject } from "./lib/outdoor-constants"
import { matchClosedShape } from "./MaterialsPanel"
import { useMemo, useState } from "react"
import { getMaterialsForDomain } from "./texture/materials-registry"
import { Button, Card, COLOR, ColorSwatchInput, Divider, EmptyState, IconButton, RangeRow, SectionLabel, SegmentedControl, SPACE } from "./texture/inspector-ui"
import { LIGHT_FIXTURE_LABELS, PlacedLight } from "./lights-constant"
import { applyBrandTheme, DEFAULT_BRAND_THEME, type BrandTheme } from "./lib/brand-theme"
import { buildFurnitureGlb, DEFAULT_FURNITURE_PALETTE, DEFAULT_MODEL_PARTS, FURNITURE_SIZE_MULTIPLIER, isCustomAsset,
    MAX_MODEL_PARTS, type ModelPart } from "./lib/custom-furniture"
import { DOOR_VARIANTS, WINDOW_VARIANTS } from "./lib/opening-options"
import { customFurnitureSize, FURNITURE_LABELS, getFurnitureFootprintFor } from "./lib/furniture-constants"
import { resolveIndoorAnchor, type IndoorAnchor } from './lib/indoor-anchors'
import { isStripHost, ROOM_MOODS, roomMoodLights, roomRgbEnabled, setRoomMood } from './lib/rgb-lighting'

import { DEFAULT_RAILING, DEFAULT_SKIRT, DEFAULT_TREAD, FlightRailingConfig, RailingSideConfig } from "./objects/stair-config"
import { RAILING_STYLE_LABELS, RailingStyle } from "./lib/stairs-constants"
import { moveRoomWall, resizeRoom } from './lib/shared-wall-editing'

const openingStates = [{ value: 'closed', label: 'Closed' }, { value: 'open', label: 'Open' }] as const
const swingDirections = [{ value: 'inward', label: 'Inward' }, { value: 'outward', label: 'Outward' }] as const

export function PropsPanel({ fp, selectedId, onChange, onDelete, sceneConfig, onChangeSceneConfig, onDuplicate, onMirror, inViewport = false }: {
    fp: FloorPlanState
    selectedId: string | null
    onChange: (fp: FloorPlanState) => void
    onDelete: () => void
    sceneConfig: SceneConfig
    onChangeSceneConfig: (cfg: SceneConfig) => void
    onDuplicate?: () => void
    onMirror?: (axis: 'horizontal' | 'vertical') => void
    inViewport?: boolean
}) {

    const pickerTheme = { border: COLOR.border, borderStrong: COLOR.borderStrong, textMuted: COLOR.textMuted }
    const [segWallSide, setSegWallSide] = useState<'interior' | 'exterior' | 'both'>('interior')
    const [shapeWallSide, setShapeWallSide] = useState<'interior' | 'exterior' | 'both'>('interior')
    const wallMaterials = getMaterialsFor('wall')
    const floorMaterials = getMaterialsFor('floor')
    const furnitureMaterials = getMaterialsFor('furniture')
    const doorMaterials = getMaterialsFor('door')
    const [skirtFlightTab, setSkirtFlightTab] = useState<'0' | '1'>('0')
    const wallSel = selectedId?.includes('::wall::')
        ? { roomId: selectedId.split('::wall::')[0], wall: selectedId.split('::wall::')[1] as 'north' | 'south' | 'east' | 'west' }
        : null
    const wallRoom = wallSel ? fp.rooms.find(r => r.id === wallSel.roomId) : null
    const [roomWallSide, setRoomWallSide] = useState<'interior' | 'exterior' | 'both'>('interior')
    const [railingFlightTab, setRailingFlightTab] = useState<'0' | '1'>('0')
    const [railingSideTab, setRailingSideTab] = useState<'left' | 'right'>('left')
    const guardEdgeSel = selectedId?.includes('::guard::')
        ? { shapeId: selectedId.split('::guard::')[0], edgeIndex: Number(selectedId.split('::guard::')[1]) }
        : null
    const guardShape = guardEdgeSel ? (fp.closedShapes ?? []).find(s => s.id === guardEdgeSel.shapeId) : null
    const guardEdgeId = guardEdgeSel ? selectedId! : null
    const guardEdgeOverride = guardShape && guardEdgeId
        ? guardShape.cutout?.guard?.edgeOverrides?.[guardEdgeId]
        : undefined

    function patchGuardEdge(patch: Partial<{
        type: 'wall' | 'railing' | 'open'
        height: number
        railingStyle: RailingStyle
        railingPostSpacing: number
        railingWidthDim: number
        railingColor: string
    }>) {
        if (!guardShape || !guardEdgeId) return
        const guard = guardShape.cutout?.guard
        if (!guard) return
        const nextOverride = { ...(guard.edgeOverrides?.[guardEdgeId] ?? { type: guard.type }), ...patch }
        onChange({
            ...fp,
            closedShapes: (fp.closedShapes ?? []).map(sh =>
                sh.id === guardShape.id
                    ? { ...sh, cutout: { ...sh.cutout!, guard: { ...guard, edgeOverrides: { ...guard.edgeOverrides, [guardEdgeId]: nextOverride } } } }
                    : sh
            ),
        })
    }

    const derivedPolygonForSelection = useMemo(
        () => deriveClosedPolygons(fp.lineNodes, fp.lineSegments).find(nodeIds => {
            const sorted = [...nodeIds].sort().join(',')
            return selectedId === `unconfigured::${sorted}` ||
                matchClosedShape(nodeIds, fp.lineNodes, fp.closedShapes ?? [])?.id === selectedId
        }),
        [fp.lineNodes, fp.lineSegments, fp.closedShapes, selectedId]
    )
    const shape: ClosedShape | undefined = derivedPolygonForSelection
        ? (matchClosedShape(derivedPolygonForSelection, fp.lineNodes, fp.closedShapes ?? [])
            ?? { id: selectedId!, nodeIds: derivedPolygonForSelection, label: undefined }) : undefined

    const room = fp.rooms.find(r => r.id === selectedId)
    const opening = fp.openings.find(o => o.id === selectedId)
    const node = fp.lineNodes.find(n => n.id === selectedId)
    const seg = fp.lineSegments.find(s => s.id === selectedId)
    const furniture = (fp.furniture ?? []).find(f => f.id === selectedId)
    const customAsset = furniture && isCustomAsset(furniture.type) ? furniture.type : undefined
    const stairs = (fp.stairs ?? []).find(s => s.id === selectedId)
    const wallDecor = (fp.wallDecor ?? []).find(d => d.id === selectedId)
    const outdoorObj = positionedOutdoorObjects(fp).find(o => o.id === selectedId)
    const light = (fp.lights ?? []).find(l => l.id === selectedId)
    const annotation = (fp.annotations ?? []).find(a => a.id === selectedId)

    // Helper functions to patch configurations
    const patchRoomScene = (patch: Partial<RoomSceneConfig>) => {
        const targetId = room?.id || wallRoom?.id
        if (!targetId) return
        const existing = sceneConfig.rooms.find(r => r.roomId === targetId)
        const nextRooms = existing
            ? sceneConfig.rooms.map(r => r.roomId === targetId ? { ...r, ...patch } : r)
            : [...sceneConfig.rooms, { roomId: targetId, wallColor: '#FFFFFF', floorMaterial: 'plain' as FloorMaterial, ...patch }]
        onChangeSceneConfig({ ...sceneConfig, rooms: nextRooms })
    }

    const patchRoomSceneById = (roomId: string, patch: Partial<RoomSceneConfig>) => {
        const existing = sceneConfig.rooms.find(r => r.roomId === roomId)
        const nextRooms = existing
            ? sceneConfig.rooms.map(r => r.roomId === roomId ? { ...r, ...patch } : r)
            : [...sceneConfig.rooms, { roomId, wallColor: '#FFFFFF', floorMaterial: 'plain' as FloorMaterial, ...patch }]
        onChangeSceneConfig({ ...sceneConfig, rooms: nextRooms })
    }

    const patchFurniture = (patch: Partial<typeof furniture>) => {
        if (!furniture) return
        onChange({
            ...fp,
            furniture: (fp.furniture ?? []).map(f => f.id === furniture.id ? { ...f, ...patch } : f)
        })
    }

    const applyShapeWallTexture = (
        side: 'interior' | 'exterior' | 'both',
        material: WallMaterial | undefined
    ) => {
        if (!shape) return

        const exists = (fp.closedShapes ?? []).some(
            sh => sh.id === shape.id
        )

        const patch: Partial<ClosedShape> = {}
        if (side === 'interior' || side === 'both') {
            patch.wallMaterial = material
        }
        if (side === 'exterior' || side === 'both') {
            patch.exteriorWallMaterial = material
        }

        const nextShapes = exists
            ? (fp.closedShapes ?? []).map(sh =>
                sh.id === shape.id
                    ? { ...sh, ...patch }
                    : sh
            )
            : [
                ...(fp.closedShapes ?? []),
                { ...shape, ...patch },
            ]

        onChange({
            ...fp,
            closedShapes: nextShapes,
        })
    }

    if (annotation) return <Card>
        <SectionLabel>Label</SectionLabel>
        <PropField label="Text"><input aria-label="Label text" value={annotation.text}
            onChange={e => onChange({ ...fp, annotations: fp.annotations.map(a => a.id === annotation.id ? { ...a, text: e.target.value } : a) })} /></PropField>
        <PropField label="X (m)"><NumInput value={annotation.x} min={-1000} max={1000} step={0.1}
            onChange={x => onChange({ ...fp, annotations: fp.annotations.map(a => a.id === annotation.id ? { ...a, x } : a) })} /></PropField>
        <PropField label="Z (m)"><NumInput value={annotation.z} min={-1000} max={1000} step={0.1}
            onChange={z => onChange({ ...fp, annotations: fp.annotations.map(a => a.id === annotation.id ? { ...a, z } : a) })} /></PropField>
        <Button variant="secondary" onClick={onDelete}>Delete label</Button>
    </Card>

    if (!room && !opening && !node && !seg && !furniture && !stairs && !wallRoom && !guardShape && !shape && !wallDecor && !outdoorObj && !light) return (
        <EmptyState label="Select a room, wall, node or opening to edit properties" />
    )

    const patchRoom = (patch: Partial<EditorRoom>) =>
        room && onChange(resizeRoom(fp, room.id, patch))

    const patchOpening = (patch: Partial<EditorOpening>) =>
        onChange({ ...fp, openings: fp.openings.map(o => o.id === opening?.id ? { ...o, ...patch, ...(('x' in patch || 'z' in patch || 'rotation' in patch || 'type' in patch) && { anchor: undefined }) } : o) })

    const patchNode = (patch: Partial<LineNode>) =>
        onChange({ ...fp, lineNodes: fp.lineNodes.map(n => n.id === node?.id ? { ...n, ...patch } : n) })

    const roomConfig = sceneConfig.rooms.find(r => r.roomId === wallRoom?.id)
    const specificWallColor = wallSel ? roomConfig?.wallOverrides?.[wallSel.wall]?.color : undefined
    const specificWallTexture = wallSel ? roomConfig?.wallOverrides?.[wallSel.wall]?.material : undefined

    const patchSpecificWall = (patch: { color?: string; material?: WallMaterial | null }) => {
        if (!wallSel || !wallRoom) return
        const existing = sceneConfig.rooms.find(r => r.roomId === wallRoom.id) || { roomId: wallRoom.id, wallColor: '#FFFFFF', floorMaterial: 'plain' }
        const currentOverrides = existing.wallOverrides || {}

        const nextRooms = sceneConfig.rooms.filter(r => r.roomId !== wallRoom.id)
        nextRooms.push({
            ...existing,
            wallOverrides: {
                ...currentOverrides,
                [wallSel.wall]: {
                    ...currentOverrides[wallSel.wall],
                    ...patch
                }
            }
        })
        onChangeSceneConfig({ ...sceneConfig, rooms: nextRooms })
    }
    const patchSegment = (patch: Partial<LineSegment>) =>
        onChange({ ...fp, lineSegments: fp.lineSegments.map(s => s.id === seg?.id ? { ...s, ...patch } : s) })

    const segSceneConfig = seg ? sceneConfig.rooms.find(r => r.roomId === seg.id) : undefined

    const patchShape = (patch: Partial<ClosedShape>) => {
        if (!shape) return
        const shapeNodeSet = new Set(shape.nodeIds)
        const existing = (fp.closedShapes ?? []).find(
            s => s.nodeIds.length === shape.nodeIds.length && s.nodeIds.every(id => shapeNodeSet.has(id))
        )
        const shapes = existing
            ? (fp.closedShapes ?? []).map(s => s === existing ? { ...s, ...patch } : s)
            : [...(fp.closedShapes ?? []), { ...shape, id: uid(), ...patch }]  // always a real fresh id when creating
        onChange({ ...fp, closedShapes: shapes })
    }

    const patchOutdoor = (patch: Partial<PlacedOutdoorObject>) => {
        if (!outdoorObj) return
        onChange({
            ...fp,
            outdoorObjects: (fp.outdoorObjects ?? []).map(o => o.id === outdoorObj.id ? { ...o, ...patch } : o)
        })
    }

    const patchLight = (patch: Partial<PlacedLight>) => {
        if (!light) return
        onChange({
            ...fp,
            lights: (fp.lights ?? []).map(l => l.id === light.id ? { ...l, ...patch } : l)
        })
    }

    const mountStrip = (anchor: IndoorAnchor, maxWidth: number) => {
        if (!light) return
        const position = resolveIndoorAnchor(anchor, fp)
        if (position) patchLight({ indoorAnchor: anchor, width: Math.min(light.width ?? 1, maxWidth),
            x: position.x, z: position.z, heightOffset: position.y })
    }

    function getOpeningWorldPos(op: EditorOpening, plan: FloorPlanState) {
        if (op.segmentNodeIds) {
            const position = getSegmentOpeningWorldPos(op, plan.lineNodes)
            return position ? { x: position.wx, z: position.wz } : null
        }
        const room = plan.rooms.find(item => item.id === op.roomId)
        if (!room) return null
        if (op.wall === 'north') return { x: room.x + op.position, z: room.z }
        if (op.wall === 'south') return { x: room.x + op.position, z: room.z + room.depth }
        if (op.wall === 'west') return { x: room.x, z: room.z + op.position }
        return { x: room.x + room.width, z: room.z + op.position }
    }

    function findNearestStairsTopHeight(fp: FloorPlanState, op: EditorOpening): number | null {
        const pos = getOpeningWorldPos(op, fp)
        if (!pos) return null
        let best: { dist: number; top: number } | null = null
        for (const s of fp.stairs ?? []) {
            const cx = s.x + s.width / 2, cz = s.z + s.depth / 2
            const dist = Math.hypot(cx - pos.x, cz - pos.z)
            if (dist > 4) continue // ignore stairs unrelated to this wall
            if (!best || dist < best.dist) best = { dist, top: s.rise ?? fp.roomHeight }
        }
        return best?.top ?? null
    }

    const landingHeight = opening?.type === 'door' ? findNearestStairsTopHeight(fp, opening) : null
    const doorVariant = opening?.variant ?? 'door-swing-single'
    const hasHingeSide = doorVariant === 'door-swing-single' || doorVariant === 'door-pivot'
    const hasSwingDirection = doorVariant.startsWith('door-swing-') || doorVariant === 'door-pivot' || doorVariant.startsWith('door-folding')

    const canDuplicate = !!(room || shape || furniture || stairs || outdoorObj || wallDecor || opening || light);
    const VARIANT_TYPES = new Set([
        'sofa_l', 'bed_single', 'bed_double', 'bed_bunk', 'dressing_table',
    ]);

    const VARIANT_OPTIONS: { id: 'modern' | 'classical'; label: string }[] = [
        { id: 'modern', label: 'Modern' },
        { id: 'classical', label: 'Classical' },
    ];

    const title = guardShape ? 'Cutout edge' : wallRoom ? 'Wall'
        : room || seg ? 'Room'
            : opening ? (OPENING_VARIANT_LABELS[opening.variant ?? (opening.type === 'door' ? 'door-swing-single' : opening.type)] ?? opening.type)
                : node ? 'Wall Node'
                    : furniture ? 'Furniture'
                        : stairs ? 'Stairs / Elevator'
                            : wallDecor ? WALL_DECOR_LABELS[wallDecor.type]
                                : light ? LIGHT_FIXTURE_LABELS[light.type]
                                    : outdoorObj ? OUTDOOR_OBJECT_LABELS[outdoorObj.type]
                                        : shape ? (shape.label || 'Area')
                                            : 'Wall Segment'

    const customControls = furniture && customAsset && <Card>
                    <SectionLabel>Custom GLB</SectionLabel>
                    {customAsset === 'custom_model' && <>
                        <PropField label="Model name">
                            <input aria-label="Model name" className="w-full rounded border p-1" maxLength={120}
                                value={furniture.modelLabel ?? ''} onChange={e => patchFurniture({ modelLabel: e.target.value })} />
                        </PropField>
                        <ModelPartsEditor parts={furniture.modelParts ?? DEFAULT_MODEL_PARTS}
                            palette={furniture.finishPalette ?? DEFAULT_FURNITURE_PALETTE}
                            onChange={modelParts => patchFurniture({ modelParts })} />
                    </>}
                    {(['targetWidth', 'targetHeight', 'targetDepth'] as const).map((key, index) => {
                        const size = customFurnitureSize(furniture, customAsset)
                        return <PropField key={key} label={['Width (m)', 'Overall height (m)', 'Depth (m)'][index]}>
                            <NumInput value={size[index]} min={0.1} max={12} step={0.05} onChange={value =>
                                patchFurniture({ [key]: value / furniture.scale / (index === 1 ? 1 : FURNITURE_SIZE_MULTIPLIER) })} />
                        </PropField>
                    })}
                    {(['wood', 'upholstery', 'metal'] as const).map((key, index) => <PropField key={key} label={['Wood', 'Main finish', 'Metal'][index]}>
                        <ColorSwatchInput value={(furniture.finishPalette ?? DEFAULT_FURNITURE_PALETTE)[key]} onChange={value =>
                            patchFurniture({ finishPalette: { ...(furniture.finishPalette ?? DEFAULT_FURNITURE_PALETTE), [key]: value } })} />
                    </PropField>)}
                    <Button variant="secondary" onClick={() => {
                        const file = buildFurnitureGlb(customAsset, customFurnitureSize(furniture, customAsset), furniture.finishPalette, furniture.modelParts)
                        const url = URL.createObjectURL(new Blob([file], { type: 'model/gltf-binary' }))
                        const link = document.createElement('a')
                        link.href = url
                        link.download = customAsset + '.glb'
                        link.click()
                        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
                    }}>Download custom GLB</Button>
    </Card>

    if (inViewport && furniture) return <FurnitureInspector item={furniture} patch={patchFurniture}
        replace={replacement => onChange({ ...fp, furniture: fp.furniture.map(item => item.id === furniture.id ? replacement : item) })}
        duplicate={onDuplicate} remove={onDelete} custom={customControls}
        curtains={<>
                    {isCurtain(furniture.type) && (
                        <PropField label="Curtains">
                            <Button variant="secondary" onClick={() => {
                                if (isCurtain(furniture.type)) patchFurniture({ curtainOpen: !curtainIsOpen(furniture.type, furniture.curtainOpen) })
                            }}>
                                {curtainIsOpen(furniture.type, furniture.curtainOpen) ? 'Close curtains' : 'Open curtains'}
                            </Button>
                        </PropField>
                    )}
        </>}
        styleOptions={<>
                    {VARIANT_TYPES.has(furniture.type) && (
                        <PropField label="Style">
                            <div style={{ display: 'flex', gap: SPACE.xxs }}>
                                {VARIANT_OPTIONS.map(opt => {
                                    const active = (furniture.variant ?? 'modern') === opt.id;
                                    return (
                                        <Button
                                            key={opt.id}
                                            flex
                                            variant={active ? 'secondary' : 'ghost'}
                                            onClick={() => patchFurniture({ variant: opt.id })}
                                        >
                                            {opt.label}
                                        </Button>
                                    );
                                })}
                            </div>
                        </PropField>
                    )}
        </>}
        move={<>
                    <PropField label="X pos (m)">
                        <NumInput value={furniture.x} min={-50} max={50} step={0.5}
                            onChange={v => patchFurniture({ x: snapFurniture(v) })} />
                    </PropField>
                    <PropField label="Height (m)">
                        <NumInput value={furniture.heightOffset ?? 0} min={0} max={fp.roomHeight} step={0.1}
                            onChange={v => patchFurniture({ heightOffset: v })} />
                    </PropField>
                    <PropField label="Z pos (m)">
                        <NumInput value={furniture.z} min={-50} max={50} step={0.5}
                            onChange={v => patchFurniture({ z: snapFurniture(v) })} />
                    </PropField>
        </>}
        resize={<>
                    <PropField label="Scale">
                        <RangeRow
                            value={Math.round((furniture.scale ?? 1) * 100)}
                            onChange={v => patchFurniture({ scale: v / 100 })}
                            format={v => `${v}%`}
                            min={50} max={150} step={5}
                        />
                    </PropField>
        </>}
        rotate={<>
            <PropField label="Angle (deg)">
                <NumInput min={-360} max={360} step={1} value={Math.round(furniture.rotation * 180 / Math.PI) % 360}
                    onChange={v => patchFurniture({rotation: v * Math.PI / 180})} />
            </PropField>
                    <div style={{ display: 'flex', gap: SPACE.xxs }}>
                        <Button flex variant="secondary" onClick={() => patchFurniture({ rotation: furniture.rotation - Math.PI / 2 })}>↺ −90°</Button>
                        <Button flex variant="secondary" onClick={() => patchFurniture({ rotation: furniture.rotation + Math.PI / 2 })}>↻ +90°</Button>
                    </div>
        </>}
    />

    return (
        <div style={{ padding: SPACE.md, display: 'flex', flexDirection: 'column', gap: SPACE.md, background: COLOR.bg }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: SPACE.xs }}>
                <div style={{ fontSize: 15, fontWeight: 600, color: COLOR.text }}>
                    {title}
                </div>
                {canDuplicate && onDuplicate && (
                    <IconButton onClick={onDuplicate} title="Duplicate (Ctrl/Cmd+D)">⎘</IconButton>
                )}
            </div>

            {guardShape && guardEdgeSel && (
                <Card>
                    <PropField label="Cutout">
                        <span style={{ fontSize: 12.5, color: COLOR.accent, fontWeight: 600 }}>
                            {guardShape.label || 'Area'} — Edge {guardEdgeSel.edgeIndex + 1}
                        </span>
                    </PropField>
                    <PropField label="Type">
                        <select
                            value={guardEdgeOverride?.type ?? guardShape.cutout?.guard?.type ?? 'wall'}
                            onChange={(e) => patchGuardEdge({ type: e.target.value as 'wall' | 'railing' | 'open' })}
                        >
                            <option value="wall">Wall</option>
                            <option value="railing">Railing</option>
                            <option value="open">Open</option>
                        </select>
                    </PropField>

                    {(guardEdgeOverride?.type ?? guardShape.cutout?.guard?.type) === 'railing' && (
                        <>
                            <Divider />
                            <PropField label="Rail Style">
                                <select
                                    value={guardEdgeOverride?.railingStyle ?? guardShape.cutout?.guard?.railingStyle ?? 'baluster'}
                                    onChange={(e) => patchGuardEdge({ railingStyle: e.target.value as RailingStyle })}
                                >
                                    {Object.entries(RAILING_STYLE_LABELS).map(([k, label]) => (
                                        <option key={k} value={k}>{label}</option>
                                    ))}
                                </select>
                            </PropField>
                        </>
                    )}

                    <Divider />
                    <PropField label="Height (m)">
                        <input
                            type="number"
                            step={0.1}
                            value={guardEdgeOverride?.height ?? guardShape.cutout?.guard?.height ?? ''}
                            placeholder="default"
                            onChange={(e) => patchGuardEdge({ height: e.target.value === '' ? undefined : Number(e.target.value) })}
                        />
                    </PropField>
                </Card>
            )}

            {wallRoom && wallSel && (
                <>
                    <Card>
                        <PropField label="Room">
                            <span style={{ fontSize: 12.5, color: COLOR.accent, fontWeight: 600 }}>
                                {wallRoom.label}
                            </span>
                        </PropField>
                        <PropField label="Wall position (m)">
                            <NumInput value={wallSel.wall === 'east' ? wallRoom.x + wallRoom.width : wallSel.wall === 'west' ? wallRoom.x : wallSel.wall === 'south' ? wallRoom.z + wallRoom.depth : wallRoom.z}
                                min={-1000} max={1000} step={0.1}
                                onChange={value => onChange(moveRoomWall(fp, wallRoom.id, wallSel.wall, value))} />
                        </PropField>
                        <PropField label="Side">
                            <Button
                                variant="secondary"
                                onClick={() => onChange({
                                    ...fp,
                                    wallDecor: (fp.wallDecor ?? []).map(d => d.id === wallDecor?.id
                                        ? { ...d, facingInward: !(d.facingInward ?? true) }
                                        : d)
                                })}
                            >
                                {(wallDecor?.facingInward ?? true) ? 'Interior side' : 'Exterior side'}
                            </Button>
                        </PropField>
                    </Card>
                    <Card>
                        <SectionLabel>Wall Appearance</SectionLabel>
                        <PropField label="Paint Color">
                            <ColorSwatchInput
                                value={specificWallColor ?? roomConfig?.wallColor ?? '#FFFFFF'}
                                onChange={v => patchSpecificWall({ color: v })}
                            />
                        </PropField>
                        <Divider />
                        <MaterialTexturePicker
                            label="Texture"
                            items={wallMaterials}
                            currentId={specificWallTexture}
                            onSelect={(id) => patchSpecificWall({ material: id as WallMaterial })}
                            onClear={() => patchSpecificWall({ material: null })}
                            theme={pickerTheme}
                        />
                    </Card>
                </>
            )}

            {shape && (
                <>
                    <Card>
                        <PropField label="Label">
                            <input
                                value={shape.label ?? ''}
                                onChange={e => patchShape({ label: e.target.value })}
                                style={{ height: 34, borderRadius: 6, width: '100%', border: `1px solid ${COLOR.borderStrong}`, background: COLOR.bgCard, color: COLOR.text, fontSize: 13, padding: '0 10px', outline: 'none' }}
                            />
                        </PropField>
                    </Card>

                    <Card>
                        <SectionLabel>Floor Cutout</SectionLabel>
                        <PropField label="Enabled">
                            <Button
                                variant="secondary"
                                onClick={() => {
                                    const exists = (fp.closedShapes ?? []).some(sh => sh.id === shape.id)
                                    const patch = { cutout: { enabled: !(shape.cutout?.enabled ?? false), openingOffset: shape.cutout?.openingOffset ?? 0.15 } }
                                    onChange({
                                        ...fp,
                                        closedShapes: exists
                                            ? (fp.closedShapes ?? []).map(sh => sh.id === shape.id ? { ...sh, ...patch } : sh)
                                            : [...(fp.closedShapes ?? []), { ...shape, ...patch }],
                                    })
                                }}
                            >
                                {(shape.cutout?.enabled ?? false) ? '☑ On (hole in floor)' : '☐ Off'}
                            </Button>
                        </PropField>
                        {(shape.cutout?.enabled ?? false) && (
                            <PropField label="Guard">
                                <select
                                    value={shape.cutout?.guard?.type ?? 'none'}
                                    onChange={(e) => {
                                        const v = e.target.value
                                        const guard = v === 'none' ? undefined : {
                                            enabled: true,
                                            type: v as 'wall' | 'railing',
                                            height: v === 'railing' ? 0.9 : undefined,
                                            railingStyle: 'baluster' as const,
                                        }
                                        onChange({
                                            ...fp,
                                            closedShapes: (fp.closedShapes ?? []).map(sh =>
                                                sh.id === shape.id ? { ...sh, cutout: { ...sh.cutout!, guard } } : sh
                                            ),
                                        })
                                    }}
                                >
                                    <option value="none">None</option>
                                    <option value="wall">Wall</option>
                                    <option value="railing">Railing</option>
                                </select>
                            </PropField>
                        )}
                        {(shape.cutout?.enabled ?? false) && (
                            <PropField label="Opening margin (m)">
                                <NumInput value={shape.cutout?.openingOffset ?? 0.15} min={0} max={1} step={0.05}
                                    onChange={v => onChange({
                                        ...fp,
                                        closedShapes: (fp.closedShapes ?? []).map(sh => sh.id === shape.id ? { ...sh, cutout: { ...(sh.cutout ?? { enabled: true }), openingOffset: v } } : sh)
                                    })} />
                            </PropField>
                        )}
                    </Card>

                    <Card>
                        <SectionLabel>Walls</SectionLabel>
                        {(shape.cutout?.enabled ?? false) ? (
                            <>
                                <div style={{ fontSize: 11, color: COLOR.textFaint, marginBottom: 4 }}>
                                    This area is a floor cutout — these settings control its guard perimeter, not a wall.
                                </div>
                                <PropField label="Guard type">
                                    <SegmentedControl
                                        options={[
                                            { value: 'wall', label: 'Wall' },
                                            { value: 'railing', label: 'Railing' },
                                        ] as const}
                                        value={shape.cutout?.guard?.type ?? 'wall'}
                                        onChange={type => onChange({
                                            ...fp,
                                            closedShapes: (fp.closedShapes ?? []).map(sh =>
                                                sh.id === shape.id
                                                    ? { ...sh, cutout: { ...sh.cutout!, guard: { ...(sh.cutout?.guard ?? { enabled: true, type: 'wall' }), enabled: true, type } } }
                                                    : sh
                                            ),
                                        })}
                                    />
                                </PropField>
                                <PropField label="Height (m)">
                                    <NumInput
                                        value={shape.cutout?.guard?.height ?? (shape.cutout?.guard?.type === 'railing' ? 0.9 : fp.roomHeight)}
                                        min={0.3} max={6} step={0.1}
                                        onChange={v => onChange({
                                            ...fp,
                                            closedShapes: (fp.closedShapes ?? []).map(sh =>
                                                sh.id === shape.id
                                                    ? { ...sh, cutout: { ...sh.cutout!, guard: { ...(sh.cutout?.guard ?? { enabled: true, type: 'wall' }), height: v } } }
                                                    : sh
                                            ),
                                        })}
                                    />
                                    <a
                                        style={{ fontSize: 11, cursor: 'pointer', color: COLOR.accent }}
                                        onClick={() => onChange({
                                            ...fp,
                                            closedShapes: (fp.closedShapes ?? []).map(sh =>
                                                sh.id === shape.id
                                                    ? { ...sh, cutout: { ...sh.cutout!, guard: { ...(sh.cutout?.guard ?? { enabled: true, type: 'wall' }), height: undefined } } }
                                                    : sh
                                            ),
                                        })}
                                    >
                                        Reset to room height ({fp.roomHeight.toFixed(2)}m)
                                    </a>
                                </PropField>
                            </>
                        ) : (
                            <>
                                <PropField label="Thickness (m)">
                                    <RangeRow
                                        value={Math.round((segmentsForShape(shape, fp.lineSegments)[0]?.thickness ?? 0.15) * 100)}
                                        onChange={v => {
                                            const targetIds = new Set(segmentsForShape(shape, fp.lineSegments).map(s => s.id))
                                            onChange({
                                                ...fp,
                                                lineSegments: fp.lineSegments.map(s => targetIds.has(s.id) ? { ...s, thickness: v / 100 } : s)
                                            })
                                        }}
                                        format={v => `${(v / 100).toFixed(2)}m`}
                                        min={2} max={200} step={1}
                                    />
                                </PropField>
                                <PropField label="Wall height (m)">
                                    <NumInput
                                        value={segmentsForShape(shape, fp.lineSegments)[0]?.height ?? fp.roomHeight}
                                        min={0.5} max={6} step={0.1}
                                        onChange={v => {
                                            const targetIds = new Set(segmentsForShape(shape, fp.lineSegments).map(s => s.id))
                                            onChange({
                                                ...fp,
                                                lineSegments: fp.lineSegments.map(s => targetIds.has(s.id) ? { ...s, height: v } : s)
                                            })
                                        }}
                                    />
                                </PropField>
                                <PropField label="Wall type">
                                    <SegmentedControl
                                        options={[
                                            { value: 'solid', label: 'Solid' },
                                            { value: 'railing', label: 'Railing' },
                                            { value: 'open', label: 'Open' },
                                        ] as const}
                                        value={segmentsForShape(shape, fp.lineSegments)[0]?.wallType ?? 'solid'}
                                        onChange={wallType => {
                                            const targetIds = new Set(segmentsForShape(shape, fp.lineSegments).map(s => s.id))
                                            onChange({
                                                ...fp,
                                                lineSegments: fp.lineSegments.map(s => targetIds.has(s.id) ? { ...s, wallType } : s)
                                            })
                                        }}
                                    />
                                </PropField>
                            </>
                        )}
                    </Card>

                    <Card>
                        <SectionLabel>Wall Texture</SectionLabel>
                        <PropField label="Side">
                            <SegmentedControl
                                options={[
                                    { value: 'interior', label: 'Interior' },
                                    { value: 'exterior', label: 'Exterior' },
                                    { value: 'both', label: 'Both' },
                                ] as const}
                                value={shapeWallSide}
                                onChange={(side) => setShapeWallSide(side)}
                            />
                        </PropField>
                        <div style={{ fontSize: 11, color: COLOR.textFaint, marginBottom: -4 }}>
                            {shapeWallSide === 'exterior'
                                ? 'Applies to the outside face of this wall.'
                                : shapeWallSide === 'both'
                                    ? 'Applies to both faces of this wall.'
                                    : 'Applies to the inside face of this wall.'}
                        </div>
                        <MaterialTexturePicker
                            label={
                                shapeWallSide === 'both'
                                    ? 'Wall Texture'
                                    : shapeWallSide === 'exterior'
                                        ? 'Exterior Wall Texture'
                                        : 'Interior Wall Texture'
                            }
                            items={wallMaterials}
                            currentId={
                                shapeWallSide === 'exterior'
                                    ? shape.exteriorWallMaterial
                                    : shape.wallMaterial
                            }
                            onSelect={(id) =>
                                applyShapeWallTexture(
                                    shapeWallSide,
                                    id as WallMaterial
                                )
                            }
                            onClear={() =>
                                applyShapeWallTexture(
                                    shapeWallSide,
                                    undefined
                                )
                            }
                            theme={pickerTheme}
                        />
                        <Divider />
                        <MaterialTexturePicker
                            label="Floor Texture"
                            items={floorMaterials}
                            currentId={shape.floorMaterial}
                            onSelect={(id) => patchShape({ floorMaterial: id as FloorMaterial })}
                            onClear={() => patchShape({ floorMaterial: undefined })}
                            theme={pickerTheme}
                        />
                    </Card>
                </>
            )}

            {room && <>
                {roomRgbEnabled() && roomMoodLights(fp, room).length > 0 && <Card>
                    <SectionLabel>Lighting mood</SectionLabel>
                    <div role="group" aria-label="Room lighting mood" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {ROOM_MOODS.map(mood => <Button key={mood} variant="secondary"
                            onClick={() => onChange({ ...fp, lights: setRoomMood(fp, room, mood) })}>
                            {mood[0].toUpperCase() + mood.slice(1)}
                        </Button>)}
                    </div>
                </Card>}
                <RoomBrandTheme key={room.id} initialTheme={sceneConfig.rooms.find(entry => entry.roomId === room.id)?.brandTheme}
                    onApply={theme => {
                        const result = applyBrandTheme(fp, sceneConfig, room, theme)
                        onChange(result.floor)
                        onChangeSceneConfig(result.sceneConfig)
                    }} />
                <Card>
                    <PropField label="Label">
                        <input value={room.label} onChange={e => patchRoom({ label: e.target.value })}
                            style={{ height: 34, borderRadius: 6, width: '100%', border: `1px solid ${COLOR.borderStrong}`, background: COLOR.bgCard, color: COLOR.text, fontSize: 13, padding: '0 10px', outline: 'none' }} />
                    </PropField>
                    <PropField label="Width (m)"><NumInput value={room.width} min={1} max={30} step={0.5} onChange={v => patchRoom({ width: v })} /></PropField>
                    <PropField label="Depth (m)"><NumInput value={room.depth} min={1} max={30} step={0.5} onChange={v => patchRoom({ depth: v })} /></PropField>
                    <PropField label="West wall (m)"><NumInput value={room.x} min={-50} max={50} step={0.5} onChange={v => patchRoom({ x: v })} /></PropField>
                    <PropField label="North wall (m)"><NumInput value={room.z} min={-50} max={50} step={0.5} onChange={v => patchRoom({ z: v })} /></PropField>
                </Card>

                <Card>
                    <SectionLabel>Floor Cutout</SectionLabel>
                    <PropField label="Enabled">
                        <Button
                            variant="secondary"
                            onClick={() => patchRoom({
                                cutout: {
                                    enabled: !(room.cutout?.enabled ?? false),
                                    openingOffset: room.cutout?.openingOffset ?? 0.15,
                                    guard: room.cutout?.guard,
                                }
                            })}
                        >
                            {(room.cutout?.enabled ?? false) ? '☑ On (hole in floor)' : '☐ Off'}
                        </Button>
                    </PropField>
                    {(room.cutout?.enabled ?? false) && (
                        <PropField label="Opening margin (m)">
                            <NumInput value={room.cutout?.openingOffset ?? 0.15} min={0} max={1} step={0.05}
                                onChange={v => patchRoom({ cutout: { ...(room.cutout ?? { enabled: true }), openingOffset: v } })} />
                        </PropField>
                    )}
                </Card>

                <Card>
                    <SectionLabel>Walls</SectionLabel>
                    {(room.cutout?.enabled ?? false) ? (
                        <>
                            <div style={{ fontSize: 11, color: COLOR.textFaint, marginBottom: 4 }}>
                                This room is a floor cutout — these settings control its guard perimeter, not a wall.
                            </div>
                            <PropField label="Guard type">
                                <SegmentedControl
                                    options={[
                                        { value: 'wall', label: 'Wall' },
                                        { value: 'railing', label: 'Railing' },
                                    ] as const}
                                    value={room.cutout?.guard?.type ?? 'wall'}
                                    onChange={type => patchRoom({
                                        cutout: {
                                            ...room.cutout!,
                                            guard: { ...(room.cutout?.guard ?? { enabled: true, type: 'wall' }), enabled: true, type }
                                        }
                                    })}
                                />
                            </PropField>
                            <PropField label="Height (m)">
                                <NumInput
                                    value={room.cutout?.guard?.height ?? (room.cutout?.guard?.type === 'railing' ? 0.9 : fp.roomHeight)}
                                    min={0.3} max={6} step={0.1}
                                    onChange={v => patchRoom({
                                        cutout: {
                                            ...room.cutout!,
                                            guard: { ...(room.cutout?.guard ?? { enabled: true, type: 'wall' }), height: v }
                                        }
                                    })}
                                />
                                <a
                                    style={{ fontSize: 11, cursor: 'pointer', color: COLOR.accent }}
                                    onClick={() => patchRoom({
                                        cutout: {
                                            ...room.cutout!,
                                            guard: { ...(room.cutout?.guard ?? { enabled: true, type: 'wall' }), height: undefined }
                                        }
                                    })}
                                >
                                    Reset to room height ({fp.roomHeight.toFixed(2)}m)
                                </a>
                            </PropField>
                        </>
                    ) : (
                        <>
                            <PropField label="Thickness (m)">
                                <RangeRow
                                    value={Math.round((room.wallThickness ?? 0.15) * 100)}
                                    onChange={v => patchRoom({ wallThickness: v / 100 })}
                                    format={v => `${(v / 100).toFixed(2)}m`}
                                    min={2} max={200} step={1}
                                />
                            </PropField>
                            <PropField label="Wall type">
                                <SegmentedControl
                                    options={[
                                        { value: 'solid', label: 'Solid' },
                                        { value: 'railing', label: 'Railing' },
                                        { value: 'open', label: 'Open' },
                                    ] as const}
                                    value={room.wallType ?? 'solid'}
                                    onChange={wallType => patchRoom({ wallType })}
                                />
                            </PropField>
                        </>
                    )}
                </Card>

                <Card>
                    <SectionLabel>Wall Texture</SectionLabel>
                    <PropField label="Side">
                        <SegmentedControl
                            options={[
                                { value: 'interior', label: 'Interior' },
                                { value: 'exterior', label: 'Exterior' },
                                { value: 'both', label: 'Both' },
                            ] as const}
                            value={roomWallSide}
                            onChange={(side) => setRoomWallSide(side)}
                        />
                    </PropField>
                    <div style={{ fontSize: 11, color: COLOR.textFaint, marginBottom: -4 }}>
                        {roomWallSide === 'exterior'
                            ? 'Applies to the outside face of this wall.'
                            : roomWallSide === 'both'
                                ? 'Applies to both faces of this wall.'
                                : 'Applies to the inside face of this wall.'}
                    </div>
                    <MaterialTexturePicker
                        label={
                            roomWallSide === 'both'
                                ? 'Wall Texture'
                                : roomWallSide === 'exterior'
                                    ? 'Exterior Wall Texture'
                                    : 'Interior Wall Texture'
                        }
                        items={wallMaterials}
                        currentId={roomWallSide === 'exterior' ? room.exteriorWallMaterial : room.wallMaterial}
                        onSelect={(id) => {
                            const patch: Partial<EditorRoom> = {}
                            if (roomWallSide === 'interior' || roomWallSide === 'both') patch.wallMaterial = id as WallMaterial
                            if (roomWallSide === 'exterior' || roomWallSide === 'both') patch.exteriorWallMaterial = id as WallMaterial
                            patchRoom(patch)
                        }}
                        onClear={() => {
                            const patch: Partial<EditorRoom> = {}
                            if (roomWallSide === 'interior' || roomWallSide === 'both') patch.wallMaterial = undefined
                            if (roomWallSide === 'exterior' || roomWallSide === 'both') patch.exteriorWallMaterial = undefined
                            patchRoom(patch)
                        }}
                        theme={pickerTheme}
                    />
                    <Divider />
                    <MaterialTexturePicker
                        label="Floor Texture"
                        items={floorMaterials}
                        currentId={sceneConfig.rooms.find(r => r.roomId === room.id)?.floorMaterial}
                        onSelect={(id) => patchRoomScene({ floorMaterial: id as FloorMaterial })}
                        onClear={() => patchRoomScene({ floorMaterial: undefined })}
                        theme={pickerTheme}
                    />
                </Card>

                <Card>
                    <SectionLabel>Appearance</SectionLabel>
                    <PropField label="Wall color">
                        <ColorSwatchInput
                            value={sceneConfig.rooms.find(r => r.roomId === room.id)?.wallColor ?? '#FFFFFF'}
                            onChange={v => patchRoomScene({ wallColor: v })}
                        />
                    </PropField>
                </Card>
            </>}

            {node && (
                <Card>
                    <PropField label="X pos (m)"><NumInput value={node.x} min={-50} max={50} step={0.5} onChange={v => patchNode({ x: snapM(v) })} /></PropField>
                    <PropField label="Z pos (m)"><NumInput value={node.z} min={-50} max={50} step={0.5} onChange={v => patchNode({ z: snapM(v) })} /></PropField>
                </Card>
            )}

            {seg && <>
                <div style={{ fontSize: 12, color: COLOR.textMuted, lineHeight: 1.5 }}>
                    Wall/floor loop with {seg.nodeIds.length} nodes. Select individual nodes to reposition.
                </div>

                {(() => {
                    const cutoutShape = (fp.closedShapes ?? []).find(sh =>
                        sh.cutout?.enabled && segmentsForShape(sh, fp.lineSegments).some(s => s.id === seg.id)
                    )

                    if (cutoutShape) {
                        const edgeIndex = segmentsForShape(cutoutShape, fp.lineSegments).findIndex(s => s.id === seg.id)
                        const guardEdgeId = edgeIndex >= 0 ? `${cutoutShape.id}::guard::${edgeIndex}` : null
                        const guard = cutoutShape.cutout?.guard
                        const guardOverride = guard && guardEdgeId ? guard.edgeOverrides?.[guardEdgeId] : undefined
                        const effType = guardOverride?.type ?? guard?.type ?? 'wall'
                        const effMaterial = guardOverride?.material ?? guard?.material

                        const patchThisEdge = (patch: Partial<{
                            type: 'wall' | 'railing' | 'open'
                            height: number
                            railingStyle: RailingStyle
                            material: WallMaterial | undefined
                            color: string | undefined
                        }>) => {
                            if (!guard || !guardEdgeId) return
                            const nextOverride = { ...(guard.edgeOverrides?.[guardEdgeId] ?? { type: guard.type }), ...patch }
                            onChange({
                                ...fp,
                                closedShapes: (fp.closedShapes ?? []).map(sh =>
                                    sh.id === cutoutShape.id
                                        ? { ...sh, cutout: { ...sh.cutout!, guard: { ...guard, edgeOverrides: { ...guard.edgeOverrides, [guardEdgeId]: nextOverride } } } }
                                        : sh
                                ),
                            })
                        }

                        return (
                            <Card>
                                <SectionLabel>Cutout Guard — {cutoutShape.label || 'Area'}</SectionLabel>
                                <div style={{ fontSize: 11.5, color: COLOR.textFaint, marginBottom: 6 }}>
                                    This edge borders a floor cutout. The wall itself is hidden — configure its guard here.
                                </div>
                                <PropField label="Type">
                                    <SegmentedControl
                                        options={[
                                            { value: 'wall', label: 'Wall' },
                                            { value: 'railing', label: 'Railing' },
                                            { value: 'open', label: 'Open' },
                                        ] as const}
                                        value={effType}
                                        onChange={type => patchThisEdge({ type })}
                                    />
                                </PropField>

                                {effType === 'railing' && (
                                    <PropField label="Rail Style">
                                        <select
                                            value={guardOverride?.railingStyle ?? guard?.railingStyle ?? 'baluster'}
                                            onChange={(e) => patchThisEdge({ railingStyle: e.target.value as RailingStyle })}
                                        >
                                            {Object.entries(RAILING_STYLE_LABELS).map(([k, label]) => (
                                                <option key={k} value={k}>{label}</option>
                                            ))}
                                        </select>
                                    </PropField>
                                )}

                                {effType !== 'open' && (
                                    <PropField label="Height (m)">
                                        <NumInput
                                            value={guardOverride?.height ?? guard?.height ?? (effType === 'railing' ? 0.9 : fp.roomHeight)}
                                            min={0.3} max={6} step={0.1}
                                            onChange={v => patchThisEdge({ height: v })}
                                        />
                                    </PropField>
                                )}

                                {effType === 'wall' && (
                                    <MaterialTexturePicker
                                        label="Guard Wall Texture"
                                        items={wallMaterials}
                                        currentId={effMaterial}
                                        onSelect={(id) => patchThisEdge({ material: id as WallMaterial })}
                                        onClear={() => patchThisEdge({ material: undefined })}
                                        theme={pickerTheme}
                                    />
                                )}
                            </Card>
                        )
                    }

                    return (
                        <Card>
                            <SectionLabel>Appearance</SectionLabel>
                            <PropField label="Thickness (m)">
                                <RangeRow
                                    value={Math.round((seg.thickness ?? 0.15) * 100)}
                                    onChange={v => patchSegment({ thickness: v / 100 })}
                                    format={v => `${(v / 100).toFixed(2)}m`}
                                    min={2} max={200} step={1}
                                />
                            </PropField>
                            <PropField label="Wall type">
                                <SegmentedControl
                                    options={[
                                        { value: 'solid', label: 'Solid' },
                                        { value: 'railing', label: 'Railing' },
                                        { value: 'open', label: 'Open' },
                                    ] as const}
                                    value={seg.wallType ?? 'solid'}
                                    onChange={wt => patchSegment({ wallType: wt })}
                                />
                            </PropField>
                            <PropField label="Height (m)">
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%' }}>
                                    <RangeRow
                                        value={Math.round((seg.height ?? fp.roomHeight) * 100)}
                                        onChange={v => patchSegment({ height: v / 100 })}
                                        format={v => `${(v / 100).toFixed(2)}m`}
                                        min={10} max={1000} step={5}
                                    />
                                    {seg.height !== undefined && (
                                        <button
                                            onClick={() => patchSegment({ height: undefined })}
                                            style={{
                                                alignSelf: 'flex-start', fontSize: 10.5, color: COLOR.accent,
                                                background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                                                textDecoration: 'underline',
                                            }}
                                        >
                                            Reset to room height ({fp.roomHeight.toFixed(2)}m)
                                        </button>
                                    )}
                                </div>
                            </PropField>
                            <PropField label="Side">
                                <SegmentedControl
                                    options={[
                                        { value: 'interior', label: 'Interior' },
                                        { value: 'exterior', label: 'Exterior' },
                                        { value: 'both', label: 'Both' },
                                    ] as const}
                                    value={segWallSide}
                                    onChange={(side) => {
                                        setSegWallSide(side)
                                        patchRoomSceneById(seg.id, { wallMaterialSide: side })
                                    }}
                                />
                            </PropField>

                            <PropField label="Wall color">
                                <ColorSwatchInput
                                    value={segSceneConfig?.wallColor ?? '#FFFFFF'}
                                    onChange={v =>
                                        patchRoomSceneById(seg.id, {
                                            wallColor: v,
                                        })
                                    }
                                />
                            </PropField>

                            <Divider />

                            <div style={{ fontSize: 11, color: COLOR.textFaint, marginBottom: -4 }}>
                                {segWallSide === 'interior'
                                    ? 'Applies to the interior face of this wall.'
                                    : segWallSide === 'exterior'
                                        ? 'Applies to the exterior face of this wall.'
                                        : 'Applies to both faces of this wall.'}
                            </div>

                            <MaterialTexturePicker
                                label="Wall Texture"
                                items={wallMaterials}
                                currentId={
                                    segWallSide === 'interior'
                                        ? segSceneConfig?.wallMaterial
                                        : segWallSide === 'exterior'
                                            ? segSceneConfig?.exteriorWallMaterial
                                            : undefined
                                }
                                onSelect={(id) => {
                                    const patch: Partial<RoomSceneConfig> = {}
                                    if (segWallSide === 'interior' || segWallSide === 'both') patch.wallMaterial = id as WallMaterial
                                    if (segWallSide === 'exterior' || segWallSide === 'both') patch.exteriorWallMaterial = id as WallMaterial
                                    patchRoomSceneById(seg.id, patch)
                                }}
                                onClear={() => {
                                    const patch: Partial<RoomSceneConfig> = {}
                                    if (segWallSide === 'interior' || segWallSide === 'both') patch.wallMaterial = undefined
                                    if (segWallSide === 'exterior' || segWallSide === 'both') patch.exteriorWallMaterial = undefined
                                    patchRoomSceneById(seg.id, patch)
                                }}
                                theme={pickerTheme}
                            />
                        </Card>
                    )
                })()}
            </>}

            {opening && <>
                <Card>
                    <SectionLabel>Opening</SectionLabel>
                    <PropField label="Width (m)"><NumInput value={opening.width} min={0.5} max={4} step={0.1} onChange={v => patchOpening({ width: v })} /></PropField>
                    {opening.type !== 'railing' && (
                        <PropField label="Height (m)">
                            <NumInput value={opening.height} min={0.1} max={Math.max(0.1, fp.roomHeight - opening.sillHeight)} step={0.05}
                                onChange={height => patchOpening({ height })} />
                        </PropField>
                    )}
                    {(opening.type === 'window' || opening.type === 'door') && (
                        <PropField label={opening.type === 'door' ? 'Base height (m)' : 'Sill height (m)'}>
                            <NumInput value={opening.sillHeight} min={0} max={fp.roomHeight - 0.3} step={0.05}
                                onChange={v => patchOpening({ sillHeight: v })} />
                        </PropField>
                    )}
                    {opening.type === 'window' && opening.variant === 'window-bay' && (
                        <PropField label="Openable panel">
                            <select
                                value={opening.bayDoorIndex ?? ''}
                                onChange={e => patchOpening({ bayDoorIndex: e.target.value === '' ? undefined : Number(e.target.value) })}
                            >
                                <option value="">None (fixed)</option>
                                {Array.from({ length: opening.bayPanelCount ?? 3 }).map((_, i) => (
                                    <option key={i} value={i}>Panel {i + 1}</option>
                                ))}
                            </select>
                        </PropField>
                    )}
                    {opening && opening.type === 'railing' && (
                        <Card>
                            <PropField label="Style">
                                <SegmentedControl
                                    options={[
                                        { value: 'baluster', label: 'Baluster' },
                                        { value: 'glass', label: 'Glass' },
                                        { value: 'cable', label: 'Cable' },
                                        { value: 'solid-panel', label: 'Solid' },
                                        { value: 'criss-cross', label: 'Criss-Cross' },
                                    ] as const}
                                    value={opening.railingStyle ?? 'baluster'}
                                    onChange={style => patchOpening({ railingStyle: style })}
                                />
                            </PropField>
                            <PropField label="Height (m)">
                                <NumInput value={opening.railingHeight ?? 0.9} min={0.6} max={1.2} step={0.05}
                                    onChange={v => patchOpening({ railingHeight: v })} />
                            </PropField>
                            <PropField label="Rail width (m)">
                                <NumInput value={opening.railingWidthDim ?? 0.05} min={0.02} max={0.12} step={0.01}
                                    onChange={v => patchOpening({ railingWidthDim: v })} />
                            </PropField>
                            {(opening.railingStyle === 'baluster' || opening.railingStyle === 'cable') && (
                                <PropField label="Post spacing (m)">
                                    <NumInput value={opening.railingPostSpacing ?? 0.12} min={0.05} max={0.3} step={0.01}
                                        onChange={v => patchOpening({ railingPostSpacing: v })} />
                                </PropField>
                            )}
                            <PropField label="Color">
                                <ColorSwatchInput
                                    value={opening.railingColor ?? '#6B5B4E'}
                                    onChange={v => patchOpening({ railingColor: v })}
                                />
                            </PropField>
                            {opening.railingSolidAbove && (
                                <PropField label="Wall starts (m)">
                                    <NumInput
                                        value={opening.railingWallStart ?? opening.railingHeight ?? 0.9}
                                        min={opening.railingHeight ?? 0.9}
                                        max={fp.roomHeight - 0.1}
                                        step={0.05}
                                        onChange={v => patchOpening({ railingWallStart: v })}
                                    />
                                </PropField>
                            )}
                            {/* NEW — wall above the railing vs open to ceiling */}
                            <PropField label="Above rail">
                                <Button
                                    variant="secondary"
                                    onClick={() => patchOpening({ railingSolidAbove: !opening.railingSolidAbove })}
                                >
                                    {opening.railingSolidAbove ? '▭ Wall' : '▢ Open'}
                                </Button>
                            </PropField>
                        </Card>
                    )}
                    {opening.type === 'door' && (opening.variant ?? 'door-swing-single') === 'door-sliding-panorama' && (
                        <Card>
                            <div style={{ fontSize: 11.5, color: COLOR.textFaint, marginBottom: -4 }}>
                                Configure glass transparency for this sliding panorama door.
                            </div>

                            <PropField label="Glass finish">
                                <select
                                    value={(opening as any).glass?.finish ?? 'clear'}
                                    onChange={e => patchOpening({
                                        glass: { ...((opening as any).glass ?? {}), finish: e.target.value },
                                    } as any)}
                                    style={{ height: 30, borderRadius: 6, width: '100%', border: `1px solid ${COLOR.borderStrong}`, background: COLOR.bgCard, color: COLOR.text, fontSize: 12.5, padding: '0 8px', outline: 'none', cursor: 'pointer' }}
                                >
                                    <option value="clear">Clear</option>
                                    <option value="tinted">Tinted</option>
                                    <option value="frosted">Frosted</option>
                                    <option value="reflective">Reflective</option>
                                </select>
                            </PropField>

                            <PropField label="Visibility">
                                <select
                                    value={(opening as any).glass?.viewMode ?? 'two-way'}
                                    onChange={e => patchOpening({
                                        glass: { ...((opening as any).glass ?? {}), viewMode: e.target.value },
                                    } as any)}
                                    style={{ height: 30, borderRadius: 6, width: '100%', border: `1px solid ${COLOR.borderStrong}`, background: COLOR.bgCard, color: COLOR.text, fontSize: 12.5, padding: '0 8px', outline: 'none', cursor: 'pointer' }}
                                >
                                    <option value="two-way">See-through both sides</option>
                                    <option value="one-way">One-way (privacy)</option>
                                </select>
                            </PropField>

                            {(opening as any).glass?.viewMode === 'one-way' && (
                                <>
                                    <PropField label="Viewable from">
                                        <select
                                            value={(opening as any).glass?.oneWayViewableFrom ?? 'front'}
                                            onChange={e => patchOpening({
                                                glass: { ...((opening as any).glass ?? {}), oneWayViewableFrom: e.target.value },
                                            } as any)}
                                            style={{ height: 30, borderRadius: 6, width: '100%', border: `1px solid ${COLOR.borderStrong}`, background: COLOR.bgCard, color: COLOR.text, fontSize: 12.5, padding: '0 8px', outline: 'none', cursor: 'pointer' }}
                                        >
                                            <option value="front">Front</option>
                                            <option value="back">Back</option>
                                        </select>
                                    </PropField>

                                    <PropField label="Blocked-side finish">
                                        <select
                                            value={(opening as any).glass?.backFinish ?? 'reflective'}
                                            onChange={e => patchOpening({
                                                glass: { ...((opening as any).glass ?? {}), backFinish: e.target.value },
                                            } as any)}
                                            style={{ height: 30, borderRadius: 6, width: '100%', border: `1px solid ${COLOR.borderStrong}`, background: COLOR.bgCard, color: COLOR.text, fontSize: 12.5, padding: '0 8px', outline: 'none', cursor: 'pointer' }}
                                        >
                                            <option value="reflective">Reflective</option>
                                            <option value="frosted">Frosted</option>
                                            <option value="tinted">Tinted</option>
                                        </select>
                                    </PropField>
                                </>
                            )}

                            <PropField label="Sides">
                                <Button
                                    variant="secondary"
                                    onClick={() => patchOpening({ invertGlassSide: !(opening as any).invertGlassSide } as any)}
                                >
                                    {(opening as any).invertGlassSide ? '⇋ Inverted' : '⇋ Invert left/right'}
                                </Button>
                            </PropField>
                        </Card>
                    )}

                    {opening.type === 'window' && (
                        ['window-casement', 'window-sliding', 'window-single-hung', 'window-double-hung', 'window-awning']
                            .includes(opening.variant ?? 'window-fixed')
                    ) && (
                            <>
                                <PropField label="State">
                                    <SegmentedControl label="Window state" options={openingStates} value={opening.isOpen ? 'open' : 'closed'}
                                        onChange={value => patchOpening({
                                            isOpen: value === 'open',
                                            openAmount: value === 'open' ? (opening.openAmount || 1) : opening.openAmount,
                                        })} />
                                </PropField>
                                <PropField label="Open amount">
                                    <VelocityRange
                                        type="range"
                                        min={0}
                                        max={1}
                                        step={0.01}
                                        value={opening.isOpen ? (opening.openAmount ?? 1) : 0}
                                        onChange={e => {
                                            const v = parseFloat(e.target.value)
                                            patchOpening({ openAmount: v, isOpen: v > 0 })
                                        }}
                                    />
                                </PropField>
                            </>
                        )}
                    <PropField label="Position (m)"><NumInput value={opening.position} min={0.3} max={20} step={0.1} onChange={v => patchOpening({ position: v })} /></PropField>
                    {opening.type === 'window' && <>
                    <PropField label="Window type">
                        <select aria-label="Window type" value={opening.variant ?? 'window-fixed'} onChange={e => patchOpening({ variant: e.target.value })}
                            className="w-full rounded border p-1">
                            {WINDOW_VARIANTS.map(variant => <option key={variant} value={variant}>{OPENING_VARIANT_LABELS[variant] ?? variant}</option>)}
                        </select>
                    </PropField>
                    <PropField label="Glazing">
                        <select aria-label="Glazing" value={opening.glazing ?? 'clear'}
                            onChange={e => patchOpening({ glazing: e.target.value as EditorOpening['glazing'] })}
                            className="w-full rounded border p-1">
                            <option value="clear">Clear glass</option>
                            <option value="frosted">Frosted glass</option>
                            <option value="smoked">Smoked glass</option>
                        </select>
                    </PropField></>}
                    {opening.type === 'door' && <>
                        <PropField label="Type">
                            <select
                                aria-label="Door type"
                                value={doorVariant}
                                onChange={e => patchOpening({ variant: e.target.value as any })}
                                style={{ height: 30, borderRadius: 6, width: '100%', border: `1px solid ${COLOR.borderStrong}`, background: COLOR.bgCard, color: COLOR.text, fontSize: 12.5, padding: '0 8px', outline: 'none', cursor: 'pointer' }}
                            >
                                {DOOR_VARIANTS.map(v => (
                                    <option key={v} value={v}>{OPENING_VARIANT_LABELS[v] ?? v}</option>
                                ))}
                            </select>
                        </PropField>
                        <PropField label="State">
                            <SegmentedControl label="Door state" options={openingStates} value={opening.isOpen ? 'open' : 'closed'}
                                onChange={value => patchOpening({ isOpen: value === 'open' })} />
                        </PropField>
                        {hasSwingDirection && <PropField label="Swing">
                            <SegmentedControl label="Swing direction" options={swingDirections}
                                value={opening.swingDirection ?? 'inward'} onChange={swingDirection => patchOpening({ swingDirection })} />
                        </PropField>}
                        {hasHingeSide && <PropField label="Hinge side">
                            <Button variant="ghost" onClick={() => patchOpening({ flipped: !opening.flipped })}>
                                Flip hinge side
                            </Button>
                        </PropField>}
                        {landingHeight !== null && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 pt-2">
                            <span className="text-xs text-neutral-600">Stair landing · {landingHeight.toFixed(2)} m</span>
                            <Button variant="ghost" disabled={opening.sillHeight === landingHeight}
                                onClick={() => patchOpening({ sillHeight: landingHeight })}>Snap to landing</Button>
                        </div>}
                    </>}
                </Card>

                {opening.type === 'door' && (
                    <Card>
                        <div style={{ fontSize: 11.5, color: COLOR.textFaint, marginBottom: -4 }}>
                            Default follows the scene door finish.
                        </div>
                        <MaterialTexturePicker
                            label="Material"
                            items={doorMaterials}
                            currentId={opening.material}
                            onSelect={(id) => patchOpening({ material: id as any })}
                            onClear={() => patchOpening({ material: undefined })}
                            theme={pickerTheme}
                        />
                    </Card>
                )}
            </>}

            {furniture && <>
                <Card>
                    <PropField label="Type">
                        <span style={{ fontSize: 12.5, color: COLOR.accent, fontWeight: 600 }}>
                            {FURNITURE_LABELS[furniture.type] ?? furniture.type}
                        </span>
                    </PropField>
                    {isCurtain(furniture.type) && (
                        <PropField label="Curtains">
                            <Button variant="secondary" onClick={() => {
                                if (isCurtain(furniture.type)) patchFurniture({ curtainOpen: !curtainIsOpen(furniture.type, furniture.curtainOpen) })
                            }}>
                                {curtainIsOpen(furniture.type, furniture.curtainOpen) ? 'Close curtains' : 'Open curtains'}
                            </Button>
                        </PropField>
                    )}
                    <PropField label="X pos (m)">
                        <NumInput value={furniture.x} min={-50} max={50} step={0.5}
                            onChange={v => patchFurniture({ x: snapFurniture(v) })} />
                    </PropField>
                    <PropField label="Height (m)">
                        <NumInput value={furniture.heightOffset ?? 0} min={0} max={fp.roomHeight} step={0.1}
                            onChange={v => patchFurniture({ heightOffset: v })} />
                    </PropField>
                    <PropField label="Z pos (m)">
                        <NumInput value={furniture.z} min={-50} max={50} step={0.5}
                            onChange={v => patchFurniture({ z: snapFurniture(v) })} />
                    </PropField>
                    <PropField label="Scale">
                        <RangeRow
                            value={Math.round((furniture.scale ?? 1) * 100)}
                            onChange={v => patchFurniture({ scale: v / 100 })}
                            format={v => `${v}%`}
                            min={50} max={150} step={5}
                        />
                    </PropField>
                    {VARIANT_TYPES.has(furniture.type) && (
                        <PropField label="Style">
                            <div style={{ display: 'flex', gap: SPACE.xxs }}>
                                {VARIANT_OPTIONS.map(opt => {
                                    const active = (furniture.variant ?? 'modern') === opt.id;
                                    return (
                                        <Button
                                            key={opt.id}
                                            flex
                                            variant={active ? 'secondary' : 'ghost'}
                                            onClick={() => patchFurniture({ variant: opt.id })}
                                        >
                                            {opt.label}
                                        </Button>
                                    );
                                })}
                            </div>
                        </PropField>
                    )}
                    <div style={{ display: 'flex', gap: SPACE.xxs }}>
                        <Button flex variant="secondary" onClick={() => patchFurniture({ rotation: furniture.rotation - Math.PI / 2 })}>↺ −90°</Button>
                        <Button flex variant="secondary" onClick={() => patchFurniture({ rotation: furniture.rotation + Math.PI / 2 })}>↻ +90°</Button>
                    </div>
                </Card>

                <div style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <span style={{ fontSize: 12.5, color: COLOR.textFaint }}>Rotation</span>
                        <input
                            type="number"
                            value={Math.round(((furniture.rotation ?? 0) * 180 / Math.PI))}
                            onChange={(e) => {
                                const deg = Number(e.target.value)
                                if (Number.isNaN(deg)) return
                                const normalizedDeg = ((deg % 360) + 360) % 360
                                patchFurniture({ rotation: normalizedDeg * Math.PI / 180 })
                            }}
                            style={{
                                width: 60,
                                fontSize: 13,
                                padding: '4px 6px',
                                border: `1px solid ${COLOR.border}`,
                                borderRadius: 6,
                                textAlign: 'right',
                            }}
                        />
                        <span style={{ fontSize: 12.5, color: COLOR.textFaint, marginLeft: -4 }}>°</span>
                    </div>

                    <VelocityRange
                        type="range"
                        min={0}
                        max={359}
                        step={1}
                        value={Math.round(((furniture.rotation ?? 0) * 180 / Math.PI + 360) % 360)}
                        onChange={(e) => {
                            const deg = Number(e.target.value)
                            patchFurniture({ rotation: deg * Math.PI / 180 })
                        }}
                        style={{ width: '100%' }}
                    />

                    <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                        <button
                            onClick={() => {
                                const current = furniture.rotation ?? 0
                                patchFurniture({ rotation: current - Math.PI / 2 })
                            }}
                            style={{
                                flex: 1,
                                padding: '8px 0',
                                fontSize: 13,
                                fontWeight: 500,
                                color: '#5B4FE8',
                                background: '#EDEBFB',
                                border: 'none',
                                borderRadius: 8,
                                cursor: 'pointer',
                            }}
                        >
                            ↺ −90°
                        </button>
                        <button
                            onClick={() => {
                                const current = furniture.rotation ?? 0
                                patchFurniture({ rotation: current + Math.PI / 2 })
                            }}
                            style={{
                                flex: 1,
                                padding: '8px 0',
                                fontSize: 13,
                                fontWeight: 500,
                                color: '#5B4FE8',
                                background: '#EDEBFB',
                                border: 'none',
                                borderRadius: 8,
                                cursor: 'pointer',
                            }}
                        >
                            ↻ +90°
                        </button>
                    </div>
                </div>

                {customControls}

                {!customAsset && (
                    <Card>
                        {furnitureMaterials.length > 0 ? (
                            <MaterialTexturePicker
                                label="Furniture Texture"
                                items={furnitureMaterials}
                                currentId={furniture.materialId}
                                onSelect={(id) => {
                                    console.log('[FurniturePicker] SELECTED ID:', id)
                                    console.log(
                                        '[FurniturePicker] UNIVERSAL MATERIAL:',
                                        MATERIAL_REGISTRY[id]
                                    )

                                    patchFurniture({
                                        materialId: id,
                                    })
                                }}
                                onClear={() => patchFurniture({ materialId: undefined })}
                                theme={pickerTheme}
                            />
                        ) : (
                            <>
                                <SectionLabel>Furniture Texture</SectionLabel>
                                <div style={{ fontSize: 11.5, color: COLOR.textFaint }}>
                                    No furniture materials wired into the universal catalog yet —
                                    see the commented-out FURNITURE_MATERIALS import in universalMaterials.ts.
                                </div>
                            </>
                        )}
                    </Card>
                )}
            </>}

            {stairs && <>
                <Card>
                    <PropField label="Type">
                        <span style={{ fontSize: 12.5, color: COLOR.accent, fontWeight: 600 }}>
                            {STAIRS_LABELS[stairs.type] ?? stairs.type}
                        </span>
                    </PropField>
                    <PropField label="X pos (m)">
                        <NumInput value={stairs.x + stairs.width / 2} min={-50} max={50} step={0.5}
                            onChange={v => onChange({ ...fp, stairs: (fp.stairs ?? []).map(s => s.id === stairs.id ? { ...s, x: snapM(v) - s.width / 2 } : s) })} />
                    </PropField>
                    <PropField label="Z pos (m)">
                        <NumInput value={stairs.z + stairs.depth / 2} min={-50} max={50} step={0.5}
                            onChange={v => onChange({ ...fp, stairs: (fp.stairs ?? []).map(s => s.id === stairs.id ? { ...s, z: snapM(v) - s.depth / 2 } : s) })} />
                    </PropField>
                    <PropField label="Rotation">
                        <RangeRow
                            value={Math.round((stairs.rotation * 180) / Math.PI)}
                            onChange={v => onChange({ ...fp, stairs: (fp.stairs ?? []).map(s => s.id === stairs.id ? { ...s, rotation: (v * Math.PI) / 180 } : s) })}
                            format={v => `${v}°`}
                            min={0} max={360} step={15}
                        />
                    </PropField>
                    <div style={{ display: 'flex', gap: SPACE.xxs }}>
                        <Button flex variant="secondary" onClick={() => onChange({ ...fp, stairs: (fp.stairs ?? []).map(s => s.id === stairs.id ? { ...s, rotation: s.rotation - Math.PI / 2 } : s) })}>↺ −90°</Button>
                        <Button flex variant="secondary" onClick={() => onChange({ ...fp, stairs: (fp.stairs ?? []).map(s => s.id === stairs.id ? { ...s, rotation: s.rotation + Math.PI / 2 } : s) })}>↻ +90°</Button>
                    </div>
                </Card>
                <Card>
                    <SectionLabel>Type</SectionLabel>
                    <SegmentedControl
                        options={[
                            { value: 'stairs-straight', label: 'Straight' },
                            { value: 'stairs-spiral', label: 'Spiral' },
                        ] as const}
                        value={stairs.type === 'stairs-u' ? 'stairs-l' : stairs.type}
                        onChange={t => onChange({ ...fp, stairs: (fp.stairs ?? []).map(s => s.id === stairs.id ? { ...s, type: t } : s) })}
                    />
                </Card>
                <Card>
                    <SectionLabel>Railing</SectionLabel>
                    <PropField label="Enabled">
                        <Button
                            variant="secondary"
                            onClick={() => onChange({
                                ...fp,
                                stairs: (fp.stairs ?? []).map(s => s.id === stairs.id
                                    ? { ...s, railing: { ...(s.railing ?? DEFAULT_RAILING), enabled: !(s.railing?.enabled ?? true) } }
                                    : s)
                            })}
                        >
                            {(stairs.railing?.enabled ?? true) ? '☑ On' : '☐ Off'}
                        </Button>
                    </PropField>

                    {(stairs.railing?.enabled ?? true) && <>
                        {(stairs.type === 'stairs-l' || stairs.type === 'stairs-u') && (
                            <PropField label="Flight">
                                <SegmentedControl
                                    options={[
                                        { value: '0', label: 'Flight 1' },
                                        { value: '1', label: 'Flight 2' },
                                    ] as const}
                                    value={railingFlightTab}
                                    onChange={setRailingFlightTab}
                                />
                            </PropField>
                        )}
                        <PropField label="Editing side">
                            <SegmentedControl
                                options={[
                                    { value: 'left', label: 'Left' },
                                    { value: 'right', label: 'Right' },
                                ] as const}
                                value={railingSideTab}
                                onChange={setRailingSideTab}
                            />
                        </PropField>

                        {(() => {
                            const isMultiFlight = stairs.type === 'stairs-l' || stairs.type === 'stairs-u'
                            const flightIndex = isMultiFlight ? Number(railingFlightTab) : 0
                            const perFlight = stairs.railing?.perFlight ?? []
                            const flightCfg = perFlight.find(p => p.flightIndex === flightIndex)
                            const sideCfg: RailingSideConfig = flightCfg?.[railingSideTab] ?? {
                                enabled: stairs.railing?.side === 'both' || stairs.railing?.side === railingSideTab,
                                style: stairs.railing?.style ?? 'baluster',
                                height: stairs.railing?.height ?? 0.9,
                                color: stairs.railing?.color,
                                postSpacing: stairs.railing?.postSpacing,
                                railingWidth: stairs.railing?.railingWidth,
                            }

                            const updateSide = (patch: Partial<RailingSideConfig>) => {
                                const nextSideCfg = { ...sideCfg, ...patch }
                                const nextFlightCfg: FlightRailingConfig = {
                                    flightIndex,
                                    left: flightCfg?.left,
                                    right: flightCfg?.right,
                                    [railingSideTab]: nextSideCfg,
                                }
                                const nextPerFlight = flightCfg
                                    ? perFlight.map(p => p.flightIndex === flightIndex ? nextFlightCfg : p)
                                    : [...perFlight, nextFlightCfg]
                                onChange({
                                    ...fp,
                                    stairs: (fp.stairs ?? []).map(s => s.id === stairs.id
                                        ? { ...s, railing: { ...(s.railing ?? DEFAULT_RAILING), perFlight: nextPerFlight } }
                                        : s)
                                })
                            }

                            return <>
                                <PropField label={`${railingSideTab === 'left' ? 'Left' : 'Right'} side`}>
                                    <Button variant="secondary" onClick={() => updateSide({ enabled: !sideCfg.enabled })}>
                                        {sideCfg.enabled ? '☑ On' : '☐ Off'}
                                    </Button>
                                </PropField>

                                {sideCfg.enabled && <>
                                    <PropField label="Style">
                                        <SegmentedControl
                                            options={[
                                                { value: 'baluster', label: 'Baluster' },
                                                { value: 'glass', label: 'Glass' },
                                                { value: 'cable', label: 'Cable' },
                                                { value: 'solid-panel', label: 'Solid' },
                                                { value: 'criss-cross', label: 'Criss-Cross' },
                                            ] as const}
                                            value={sideCfg.style}
                                            onChange={style => updateSide({ style })}
                                        />
                                    </PropField>
                                    <PropField label="Height (m)">
                                        <NumInput value={sideCfg.height} min={0.6} max={1.2} step={0.05}
                                            onChange={height => updateSide({ height })} />
                                    </PropField>
                                    <PropField label="Rail width (m)">
                                        <NumInput value={sideCfg.railingWidth ?? 0.05} min={0.02} max={0.12} step={0.01}
                                            onChange={railingWidth => updateSide({ railingWidth })} />
                                    </PropField>
                                    {(sideCfg.style === 'baluster' || sideCfg.style === 'cable') && (
                                        <PropField label="Post spacing (m)">
                                            <NumInput value={sideCfg.postSpacing ?? 0.12} min={0.05} max={0.3} step={0.01}
                                                onChange={postSpacing => updateSide({ postSpacing })} />
                                        </PropField>
                                    )}
                                    <PropField label="Color">
                                        <ColorSwatchInput
                                            value={sideCfg.color ?? '#6B5B4E'}
                                            onChange={color => updateSide({ color })}
                                        />
                                    </PropField>
                                </>}
                            </>
                        })()}
                    </>}
                </Card>

                <Card>
                    <SectionLabel>Skirt (closed sides)</SectionLabel>
                    <PropField label="Enabled">
                        <Button
                            variant="secondary"
                            onClick={() => onChange({
                                ...fp,
                                stairs: (fp.stairs ?? []).map(s => s.id === stairs.id
                                    ? { ...s, skirt: { ...(s.skirt ?? DEFAULT_SKIRT), enabled: !(s.skirt?.enabled ?? false) } }
                                    : s)
                            })}
                        >
                            {(stairs.skirt?.enabled ?? false) ? '☑ Closed' : '☐ Open (hollow)'}
                        </Button>
                    </PropField>

                    {(stairs.skirt?.enabled ?? false) && <>
                        {(stairs.type === 'stairs-l' || stairs.type === 'stairs-u') ? (
                            <PropField label="Flight">
                                <SegmentedControl
                                    options={[
                                        { value: '0', label: 'Flight 1' },
                                        { value: '1', label: 'Flight 2' },
                                    ] as const}
                                    value={skirtFlightTab}
                                    onChange={setSkirtFlightTab}
                                />
                            </PropField>
                        ) : null}

                        {(['left', 'right', 'front', 'back'] as const).map(side => {
                            const activeFlight = (stairs.type === 'stairs-l' || stairs.type === 'stairs-u') ? Number(skirtFlightTab) : 0
                            const flightCfg = stairs.skirt?.perFlight?.find(p => p.flightIndex === activeFlight)
                            const active = flightCfg?.sides?.includes(side) ?? false
                            return (
                                <PropField key={side} label={side[0].toUpperCase() + side.slice(1)}>
                                    <Button
                                        variant={active ? 'secondary' : 'ghost'}
                                        onClick={() => {
                                            const perFlight = stairs.skirt?.perFlight ?? []
                                            const existing = perFlight.find(p => p.flightIndex === activeFlight)
                                            const nextSides = existing
                                                ? (active ? existing.sides.filter(s => s !== side) : [...existing.sides, side])
                                                : [side]
                                            const nextPerFlight = existing
                                                ? perFlight.map(p => p.flightIndex === activeFlight ? { ...p, sides: nextSides } : p)
                                                : [...perFlight, { flightIndex: activeFlight, sides: nextSides }]
                                            onChange({
                                                ...fp,
                                                stairs: (fp.stairs ?? []).map(s => s.id === stairs.id
                                                    ? { ...s, skirt: { ...(s.skirt ?? DEFAULT_SKIRT), perFlight: nextPerFlight } }
                                                    : s)
                                            })
                                        }}
                                    >
                                        {active ? '☑' : '☐'}
                                    </Button>
                                </PropField>
                            )
                        })}
                        <Divider />
                        <MaterialTexturePicker
                            label="Skirt Material"
                            items={getMaterialsFor('stairs')}
                            currentId={stairs.skirt?.materialId}
                            onSelect={(id) => onChange({
                                ...fp,
                                stairs: (fp.stairs ?? []).map(s => s.id === stairs.id
                                    ? { ...s, skirt: { ...(s.skirt ?? DEFAULT_SKIRT), materialId: id } }
                                    : s)
                            })}
                            onClear={() => onChange({
                                ...fp,
                                stairs: (fp.stairs ?? []).map(s => s.id === stairs.id
                                    ? { ...s, skirt: { ...(s.skirt ?? DEFAULT_SKIRT), materialId: undefined } }
                                    : s)
                            })}
                            theme={pickerTheme}
                        />
                    </>}
                </Card>
                {stairs && (
                    <Card>
                        <MaterialTexturePicker
                            label="Step Material"
                            items={getMaterialsFor('stairs')}
                            currentId={stairs.materialId}
                            onSelect={(id) => onChange({ ...fp, stairs: (fp.stairs ?? []).map(s => s.id === stairs.id ? { ...s, materialId: id } : s) })}
                            onClear={() => onChange({ ...fp, stairs: (fp.stairs ?? []).map(s => s.id === stairs.id ? { ...s, materialId: undefined } : s) })}
                            theme={pickerTheme}
                        />
                    </Card>
                )}
                <Card>
                    <SectionLabel>Geometry</SectionLabel>
                    <PropField label="Width (m)">
                        <NumInput
                            value={stairs.width}
                            min={0.6}
                            max={4}
                            step={0.1}
                            onChange={v => onChange({
                                ...fp,
                                stairs: (fp.stairs ?? []).map(s => s.id === stairs.id
                                    ? { ...s, width: v, ...(s.type === 'stairs-spiral' ? { depth: v } : {}) }
                                    : s)
                            })}
                        />
                    </PropField>

                    {/* NEW — total flight length, independent of step count. Changes d,
        which StraightStairs/LStairs/UStairs all already use to recompute
        each tread's run/spacing without touching numTreads. */}
                    {stairs.type !== 'stairs-spiral' && (
                        <PropField label="Length (m)">
                            <NumInput
                                value={stairs.depth}
                                min={1}
                                max={12}
                                step={0.1}
                                onChange={v => onChange({
                                    ...fp,
                                    stairs: (fp.stairs ?? []).map(s => s.id === stairs.id ? { ...s, depth: v } : s)
                                })}
                            />
                        </PropField>
                    )}

                    <PropField label="Rise (m)">
                        <NumInput value={stairs.rise ?? fp.roomHeight} min={1} max={6} step={0.1}
                            onChange={v => onChange({ ...fp, stairs: (fp.stairs ?? []).map(s => s.id === stairs.id ? { ...s, rise: v } : s) })} />
                    </PropField>
                    <Card>
                        <SectionLabel>Tread Style</SectionLabel>
                        <PropField label="Style">
                            <SegmentedControl
                                options={[
                                    { value: 'floating', label: 'Open Riser' },
                                    { value: 'closed', label: 'Closed Riser' },
                                ] as const}
                                value={stairs.tread?.mode ?? 'floating'}
                                onChange={mode => onChange({
                                    ...fp,
                                    stairs: (fp.stairs ?? []).map(s => s.id === stairs.id
                                        ? { ...s, tread: { ...(s.tread ?? DEFAULT_TREAD), mode } }
                                        : s)
                                })}
                            />
                        </PropField>

                        {(stairs.tread?.mode ?? 'floating') === 'floating' && (
                            <PropField label="Gap (m)">
                                <NumInput value={stairs.tread?.gap ?? 0.03} min={0} max={0.3} step={0.005}
                                    onChange={v => onChange({
                                        ...fp,
                                        stairs: (fp.stairs ?? []).map(s => s.id === stairs.id
                                            ? { ...s, tread: { ...(s.tread ?? DEFAULT_TREAD), gap: v } }
                                            : s)
                                    })} />
                            </PropField>
                        )}

                        <PropField label="Tread depth (m)">
                            <NumInput value={stairs.tread?.depth ?? 0} min={0} max={1.5} step={0.01}
                                onChange={v => onChange({
                                    ...fp,
                                    stairs: (fp.stairs ?? []).map(s => s.id === stairs.id
                                        ? { ...s, tread: { ...(s.tread ?? DEFAULT_TREAD), depth: v || undefined } }
                                        : s)
                                })} />
                        </PropField>
                        <PropField label="Tread thickness (m)">
                            <NumInput value={stairs.tread?.thickness ?? 0} min={0} max={0.4} step={0.005}
                                onChange={v => onChange({
                                    ...fp,
                                    stairs: (fp.stairs ?? []).map(s => s.id === stairs.id
                                        ? { ...s, tread: { ...(s.tread ?? DEFAULT_TREAD), thickness: v || undefined } }
                                        : s)
                                })} />
                        </PropField>
                    </Card>
                    {(stairs.type === 'stairs-l' || stairs.type === 'stairs-u') ? (
                        <>
                            <PropField label="Steps (flight 1)">
                                <NumInput value={stairs.steps1 ?? Math.round(((stairs.rise ?? fp.roomHeight) / 2) / 0.18)} min={3} max={30} step={1}
                                    onChange={v => onChange({ ...fp, stairs: (fp.stairs ?? []).map(s => s.id === stairs.id ? { ...s, steps1: Math.round(v) } : s) })} />
                            </PropField>
                            <PropField label="Steps (flight 2)">
                                <NumInput value={stairs.steps2 ?? Math.round(((stairs.rise ?? fp.roomHeight) / 2) / 0.18)} min={3} max={30} step={1}
                                    onChange={v => onChange({ ...fp, stairs: (fp.stairs ?? []).map(s => s.id === stairs.id ? { ...s, steps2: Math.round(v) } : s) })} />
                            </PropField>
                        </>
                    ) : (stairs.type === 'stairs-straight' || stairs.type === 'stairs-spiral') && (
                        <PropField label="Steps">
                            <NumInput value={stairs.steps ?? 20} min={3} max={40} step={1}
                                onChange={v => onChange({ ...fp, stairs: (fp.stairs ?? []).map(s => s.id === stairs.id ? { ...s, steps: Math.round(v) } : s) })} />
                        </PropField>
                    )}
                </Card>
            </>}

            {outdoorObj && <>
                <Card>
                    <PropField label="Type">
                        {inViewport ? <select aria-label="Outdoor object type" value={outdoorObj.type}
                            className="w-full min-w-0 rounded border px-1 py-1 text-xs"
                            onChange={event => {
                                const type = OUTDOOR_OBJECT_TYPES.find(option => option === event.target.value)
                                if (type && type !== outdoorObj.type) patchOutdoor({ type, width: undefined, depth: undefined, color: undefined, materialId: undefined })
                            }}>
                            {OUTDOOR_OBJECT_TYPES.map(type => <option key={type} value={type}>{OUTDOOR_OBJECT_LABELS[type]}</option>)}
                        </select> : <span style={{ fontSize: 12.5, color: COLOR.accent, fontWeight: 600 }}>
                            {OUTDOOR_OBJECT_LABELS[outdoorObj.type]}
                        </span>}
                    </PropField>
                    <PropField label="X pos (m)">
                        <NumInput value={outdoorObj.x} min={-50} max={50} step={0.5} onChange={v => patchOutdoor({ x: snapM(v) })} />
                    </PropField>
                    <PropField label="Z pos (m)">
                        <NumInput value={outdoorObj.z} min={-50} max={50} step={0.5} onChange={v => patchOutdoor({ z: snapM(v) })} />
                    </PropField>
                    <PropField label="Rotation">
                        <RangeRow
                            value={Math.round((outdoorObj.rotation * 180) / Math.PI)}
                            onChange={v => patchOutdoor({ rotation: (v * Math.PI) / 180 })}
                            format={v => `${v}°`}
                            min={0} max={360} step={15}
                        />
                    </PropField>
                    <PropField label="Scale">
                        <RangeRow
                            value={Math.round((outdoorObj.scale ?? 1) * 100)}
                            onChange={v => patchOutdoor({ scale: v / 100 })}
                            format={v => `${v}%`}
                            min={50} max={150} step={5}
                        />
                    </PropField>
                </Card>

                {!['crosswalk', 'dustbin', 'bench', 'mailbox'].includes(outdoorObj.type) && <Card>
                    <PropField label="Width (m)">
                        <NumInput value={outdoorFootprint(outdoorObj).w} min={0.3} max={60} step={0.1} onChange={v => patchOutdoor({ width: v })} />
                    </PropField>
                    <PropField label="Depth (m)">
                        <NumInput value={outdoorFootprint(outdoorObj).d} min={0.3} max={40} step={0.1} onChange={v => patchOutdoor({ depth: v })} />
                    </PropField>
                    {outdoorObj.type === 'patio_umbrella' && <PropField label="Canopy tilt">
                        <NumInput value={(outdoorObj.tilt ?? 0) * 180 / Math.PI} min={-30} max={30} step={1}
                            onChange={value => patchOutdoor({ tilt: value * Math.PI / 180 })} />
                    </PropField>}
                    <PropField label="Color">
                        <ColorSwatchInput value={outdoorObj.color ?? (outdoorObj.type === 'sidewalk' ? '#B5ADA1' : '#414A39')}
                            onChange={color => patchOutdoor({ color })} />
                    </PropField>
                </Card>}

                {outdoorObj.type === 'bench' && (
                    <Card>
                        <MaterialTexturePicker
                            label="Material"
                            items={getMaterialsForDomain('outdoor').map(({ key, def }) => ({
                                id: key, label: def.label ?? key, swatch: def.color, thumbnail: def.textureUrl,
                                category: def.category as any, appliesTo: ['outdoor'],
                            }))}
                            currentId={outdoorObj.materialId}
                            onSelect={(id) => patchOutdoor({ materialId: id })}
                            onClear={() => patchOutdoor({ materialId: undefined })}
                            theme={pickerTheme}
                        />
                    </Card>
                )}
            </>}

            {light && <>
                <Card>
                    <PropField label="Power">
                        <button type="button" aria-pressed={light.enabled !== false && light.intensity > 0}
                            onClick={() => patchLight(toggleLightPower(light))}
                            className="w-full rounded-md border border-neutral-200 px-3 py-2 text-sm">
                            {light.enabled !== false && light.intensity > 0 ? 'On - click to switch off' : 'Off - click to switch on'}
                        </button>
                    </PropField>
                    <PropField label="Type">
                        <span style={{ fontSize: 12.5, color: COLOR.accent, fontWeight: 600 }}>
                            {LIGHT_FIXTURE_LABELS[light.type]}
                        </span>
                    </PropField>

                    {light.x !== undefined && !light.wall && !light.segmentNodeIds && !light.indoorAnchor && (
                        <>
                            <PropField label="X pos (m)">
                                <NumInput value={light.x} min={-50} max={50} step={0.5}
                                    onChange={v => patchLight({ x: snapM(v) })} />
                            </PropField>
                            <PropField label="Z pos (m)">
                                <NumInput value={light.z ?? 0} min={-50} max={50} step={0.5}
                                    onChange={v => patchLight({ z: snapM(v) })} />
                            </PropField>
                        </>
                    )}

                    {(light.wall || light.segmentNodeIds) && !light.indoorAnchor && (
                        <>
                            <PropField label="Position (m)">
                                <NumInput value={light.position ?? 0} min={0} max={20} step={0.1}
                                    onChange={v => patchLight({ position: v })} />
                            </PropField>
                            {/* Which side of the wall the fixture faces — mirrors the
                                same control wallDecor already has, using the same
                                facingInward field on PlacedLight. */}
                            <PropField label="Side">
                                <Button
                                    variant="secondary"
                                    onClick={() => patchLight({ facingInward: !(light.facingInward ?? true) })}
                                >
                                    {(light.facingInward ?? true) ? 'Interior side' : 'Exterior side'}
                                </Button>
                            </PropField>
                        </>
                    )}

                    {!light.indoorAnchor && <PropField label="Height (m)">
                        <NumInput value={light.heightOffset} min={0} max={fp.roomHeight} step={0.1}
                            onChange={v => patchLight({ heightOffset: v })} />
                    </PropField>}

                    {light.type === 'shelf_strip' && !light.indoorAnchor && (
                        <PropField label="Width (m)">
                            <NumInput value={light.width ?? 1} min={0.2} max={4} step={0.1}
                                onChange={v => patchLight({ width: v })} />
                        </PropField>
                    )}

                    {light.type === 'shelf_strip' && roomRgbEnabled() && <>
                        <PropField label="Effect">
                            <select aria-label="Strip light effect" value={light.mode ?? 'static'} style={{ width: '100%' }}
                                onChange={event => {
                                    const mode = event.target.value
                                    if (mode === 'static' || mode === 'breathing' || mode === 'rainbow') patchLight({ mode })
                                }}>
                                <option value="static">Static</option>
                                <option value="breathing">Breathing</option>
                                <option value="rainbow">Rainbow</option>
                                <option value="music_reactive" disabled>Music reactive (unavailable)</option>
                            </select>
                        </PropField>
                        {light.roomId && light.wall && <PropField label="Wall mount">
                            <select aria-label="Strip wall mount" style={{ width: '100%' }}
                                value={light.indoorAnchor?.kind === 'room_edge' ? light.indoorAnchor.level : ''}
                                onChange={event => {
                                    const level = event.target.value
                                    if (!level) { patchLight({ indoorAnchor: undefined }); return }
                                    if ((level !== 'cove' && level !== 'baseboard') || !light.roomId || !light.wall) return
                                    const host = fp.rooms.find(entry => entry.id === light.roomId)
                                    if (!host) return
                                    const maxWidth = light.wall === 'north' || light.wall === 'south' ? host.width : host.depth
                                    const halfWidth = Math.min(light.width ?? 1, maxWidth) / 2
                                    const position = Math.max(halfWidth, Math.min(maxWidth - halfWidth, light.position ?? 0))
                                    mountStrip({ kind: 'room_edge', targetId: light.roomId, side: light.wall, position, level }, maxWidth)
                                }}>
                                <option value="">Wall height</option>
                                <option value="baseboard">Baseboard</option>
                                <option value="cove">Ceiling cove</option>
                            </select>
                        </PropField>}
                        <PropField label="Furniture mount">
                            <select aria-label="Strip furniture mount" style={{ width: '100%' }}
                                value={light.indoorAnchor?.kind === 'underside' || light.indoorAnchor?.kind === 'surface' ? light.indoorAnchor.targetId : ''}
                                onChange={event => {
                                    const host = fp.furniture.find(item => item.id === event.target.value && isStripHost(item.type))
                                    if (!host) { patchLight({ indoorAnchor: undefined }); return }
                                    mountStrip({ kind: 'underside', targetId: host.id }, getFurnitureFootprintFor(host).w)
                                }}>
                                <option value="">None</option>
                                {fp.furniture.filter(item => isStripHost(item.type)).map((item, index) =>
                                    <option key={item.id} value={item.id}>{FURNITURE_LABELS[item.type] ?? item.type} {index + 1}</option>)}
                            </select>
                        </PropField>
                    </>}

                    <PropField label="Color">
                        <ColorSwatchInput value={light.color} onChange={v => patchLight({ color: v })} />
                    </PropField>

                    <PropField label="Intensity">
                        <RangeRow
                            value={Math.round(light.intensity * 10)}
                            onChange={v => patchLight({ intensity: v / 10 })}
                            format={v => (v / 10).toFixed(1)}
                            min={0} max={100} step={1}
                        />
                    </PropField>

                    <PropField label="Scale">
                        <RangeRow
                            value={Math.round((light.scale ?? 1) * 100)}
                            onChange={v => patchLight({ scale: v / 100 })}
                            format={v => `${v}%`}
                            min={50} max={150} step={5}
                        />
                    </PropField>

                    <PropField label="Shadows">
                        <Button variant="secondary" onClick={() => patchLight({ castShadow: !light.castShadow })}>
                            {light.castShadow ? '☑ Casts shadow' : '☐ No shadow'}
                        </Button>
                    </PropField>
                </Card>

                {light.type === 'spotlight' && (
                    <Card>
                        <SectionLabel>Aim</SectionLabel>
                        <PropField label="Yaw">
                            <RangeRow
                                value={Math.round(((light.aimRotation ?? 0) * 180) / Math.PI)}
                                onChange={v => patchLight({ aimRotation: (v * Math.PI) / 180 })}
                                format={v => `${v}°`}
                                min={-180} max={180} step={5}
                            />
                        </PropField>
                        <PropField label="Tilt">
                            <RangeRow
                                value={Math.round(((light.aimTilt ?? -0.3) * 180) / Math.PI)}
                                onChange={v => patchLight({ aimTilt: (v * Math.PI) / 180 })}
                                format={v => `${v}°`}
                                min={-80} max={10} step={5}
                            />
                        </PropField>
                    </Card>
                )}

                {light.type === 'string_lights' && (
                    <Card>
                        <SectionLabel>String</SectionLabel>
                        <PropField label="Bulb count">
                            <NumInput value={light.bulbCount ?? 12} min={4} max={40} step={1}
                                onChange={v => patchLight({ bulbCount: Math.round(v) })} />
                        </PropField>
                    </Card>
                )}
            </>}

            {wallDecor && (
                <Card>
                    {(wallDecor.type === 'brand_sign' || wallDecor.text !== undefined) && <>
                        <PropField label="Sign background">
                            <ColorSwatchInput value={wallDecor.backgroundColor ?? '#414A39'} onChange={backgroundColor =>
                                onChange({ ...fp, wallDecor: fp.wallDecor.map(item => item.id === wallDecor.id ? { ...item, backgroundColor } : item) })} />
                        </PropField>
                        <PropField label="Sign lettering">
                            <ColorSwatchInput value={wallDecor.textColor ?? '#F8EFDF'} onChange={textColor =>
                                onChange({ ...fp, wallDecor: fp.wallDecor.map(item => item.id === wallDecor.id ? { ...item, textColor } : item) })} />
                        </PropField>
                        <PropField label="Sign text"><input aria-label="Sign text" value={wallDecor.text ?? ''} maxLength={40}
                            onChange={event => onChange({ ...fp, wallDecor: fp.wallDecor.map(item => item.id === wallDecor.id ? { ...item, text: event.target.value } : item) })}
                            style={{ width: '100%', padding: 8, border: '1px solid #ddd', borderRadius: 8 }} /></PropField>
                        <PropField label="Sign subtitle"><input aria-label="Sign subtitle" value={wallDecor.subtitle ?? ''} maxLength={80}
                            onChange={event => onChange({ ...fp, wallDecor: fp.wallDecor.map(item => item.id === wallDecor.id ? { ...item, subtitle: event.target.value } : item) })}
                            style={{ width: '100%', padding: 8, border: '1px solid #ddd', borderRadius: 8 }} /></PropField>
                    </>}
                    <PropField label="Type">
                        <span style={{ fontSize: 12.5, color: COLOR.accent, fontWeight: 600 }}>
                            {WALL_DECOR_LABELS[wallDecor.type]}
                        </span>
                    </PropField>
                    <PropField label="Position (m)">
                        <NumInput value={wallDecor.position} min={0} max={20} step={0.1}
                            onChange={v => onChange({ ...fp, wallDecor: (fp.wallDecor ?? []).map(d => d.id === wallDecor.id ? { ...d, position: v } : d) })} />
                    </PropField>
                    <PropField label="Height (m)">
                        <NumInput value={wallDecor.heightOffset} min={0} max={fp.roomHeight} step={0.1}
                            onChange={v => onChange({ ...fp, wallDecor: (fp.wallDecor ?? []).map(d => d.id === wallDecor.id ? { ...d, heightOffset: v } : d) })} />
                    </PropField>
                    <PropField label="Width (m)">
                        <NumInput value={wallDecor.width} min={0.2} max={4} step={0.1}
                            onChange={v => onChange({ ...fp, wallDecor: (fp.wallDecor ?? []).map(d => d.id === wallDecor.id ? { ...d, width: v } : d) })} />
                    </PropField>
                    <PropField label="Side">
                        <Button
                            variant="secondary"
                            onClick={() => onChange({
                                ...fp,
                                wallDecor: (fp.wallDecor ?? []).map(d => d.id === wallDecor.id
                                    ? { ...d, facingInward: !(d.facingInward ?? true) }
                                    : d)
                            })}
                        >
                            {(wallDecor.facingInward ?? true) ? 'Interior side' : 'Exterior side'}
                        </Button>
                    </PropField>
                    <PropField label="Rotation">
                        <RangeRow
                            value={Math.round(((wallDecor.rotation ?? 0) * 180) / Math.PI)}
                            onChange={v => onChange({
                                ...fp,
                                wallDecor: (fp.wallDecor ?? []).map(d => d.id === wallDecor.id
                                    ? { ...d, rotation: (v * Math.PI) / 180 }
                                    : d)
                            })}
                            format={v => `${v}°`}
                            min={-180} max={180} step={5}
                        />
                    </PropField>
                </Card>
            )}
            {
                shape?.cutout &&
                <Card>
                    <SectionLabel>Floor Cutout</SectionLabel>
                    <PropField label="Enabled">
                        <Button
                            variant="secondary"
                            onClick={() => {
                                const exists = (fp.closedShapes ?? []).some(sh => sh.id === shape.id)
                                const patch = { cutout: { enabled: !(shape.cutout?.enabled ?? false), openingOffset: shape.cutout?.openingOffset ?? 0.15 } }
                                onChange({
                                    ...fp,
                                    closedShapes: exists
                                        ? (fp.closedShapes ?? []).map(sh => sh.id === shape.id ? { ...sh, ...patch } : sh)
                                        : [...(fp.closedShapes ?? []), { ...shape, ...patch }],
                                })
                            }}
                        >
                            {(shape.cutout?.enabled ?? false) ? '☑ On (hole in floor)' : '☐ Off'}
                        </Button>
                    </PropField>
                    {(shape.cutout?.enabled ?? false) && (
                        <PropField label="Opening margin (m)">
                            <NumInput value={shape.cutout?.openingOffset ?? 0.15} min={0} max={1} step={0.05}
                                onChange={v => onChange({
                                    ...fp,
                                    closedShapes: (fp.closedShapes ?? []).map(sh => sh.id === shape.id ? { ...sh, cutout: { ...(sh.cutout ?? { enabled: true }), openingOffset: v } } : sh)
                                })} />
                        </PropField>
                    )}
                </Card>
            }

            {(!wallRoom && !guardShape) && <Button
                variant="danger"
                onClick={onDelete}
                style={{ marginTop: SPACE.xxs }}
            >
                Delete {room ? 'room' : opening ? 'opening' : node ? 'node' : furniture ? 'furniture' : stairs ? 'stairs' : wallDecor ? 'decor item' : light ? 'light' : outdoorObj ? 'object' : shape ? 'area' : 'segment'}
            </Button>}
        </div>
    )
}


function PropField({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="grid min-h-8 grid-cols-[minmax(62px,0.9fr)_minmax(0,1.6fr)] items-center gap-2">
            <span className="text-xs font-medium leading-tight text-neutral-600">{label}</span>
            <div className="flex min-w-0 flex-wrap items-center gap-1">
                {children}
            </div>
        </div>
    )
}

function NumInput({ value, min, max, step, onChange }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {

    const inputStyle: React.CSSProperties = {
        height: 26, borderRadius: 5, width: '100%',
        border: `1px solid ${THEME.borderStrong}`,
        background: COLOR.bgCard,
        color: THEME.text, fontSize: 12,
        padding: '0 8px', outline: 'none',
    }
    return (
        <input type="number" min={min} max={max} step={step} value={value.toFixed(2)}
            onChange={e => onChange(Math.max(min, Math.min(max, parseFloat(e.target.value) || min)))}
            style={{ ...inputStyle, width: 72 }} />
    )
}

function ModelPartsEditor({ parts, palette, onChange }: {
    parts: ModelPart[]
    palette: typeof DEFAULT_FURNITURE_PALETTE
    onChange: (parts: ModelPart[]) => void
}) {
    return <div className="space-y-2">
        {parts.map((part, index) => {
            const patch = (change: Partial<ModelPart>) => onChange(parts.map((item, i) => i === index ? { ...item, ...change } : item))
            return <details key={index} className="rounded border p-2">
                <summary className="cursor-pointer text-sm">Part {index + 1} · {part.shape === 'box' ? 'Box' : 'Cylinder'}</summary>
                <PropField label="Shape">
                    <select aria-label={`Part ${index + 1} shape`} value={part.shape} onChange={e => patch({ shape: e.target.value as ModelPart['shape'] })}>
                        <option value="box">Box</option><option value="cylinder">Cylinder</option>
                    </select>
                </PropField>
                {(['position', 'size'] as const).flatMap(field => part[field].map((value, axis) => (
                    <PropField key={field + axis} label={field === 'position' ? ['X (m)', 'Y (m)', 'Z (m)'][axis] : ['Width (m)', 'Height (m)', 'Depth (m)'][axis]}>
                        <NumInput value={value} min={field === 'position' ? -20 : .01} max={20} step={.01} onChange={value => {
                            const vector = [...part[field]] as ModelPart[typeof field]
                            vector[axis] = value
                            patch({ [field]: vector })
                        }} />
                    </PropField>
                )))}
                <PropField label="Finish">
                    <select aria-label={`Part ${index + 1} finish`} value={part.finish ?? 'wood'} onChange={e => patch({ finish: e.target.value as ModelPart['finish'], color: undefined })}>
                        <option value="wood">Wood</option><option value="upholstery">Main finish</option><option value="metal">Metal</option>
                    </select>
                </PropField>
                <PropField label="Part color"><ColorSwatchInput value={part.color ?? palette[part.finish ?? 'wood']} onChange={color => patch({ color })} /></PropField>
                <PropField label="Opacity"><NumInput value={part.opacity ?? 1} min={.05} max={1} step={.05} onChange={opacity => patch({ opacity })} /></PropField>
                <Button variant="secondary" disabled={parts.length === 1} onClick={() => onChange(parts.filter((_, i) => i !== index))}>Remove part</Button>
            </details>
        })}
        <Button variant="secondary" disabled={parts.length >= MAX_MODEL_PARTS} onClick={() => onChange([...parts,
            { shape: 'box', size: [.4, .4, .4], position: [.25, .2, 0], finish: 'wood' },
        ])}>Add shape</Button>
    </div>
}

function RoomBrandTheme({ initialTheme, onApply }: { initialTheme?: BrandTheme; onApply: (theme: BrandTheme) => void }) {
    const [draft, setDraft] = useState<Partial<BrandTheme>>({})
    const theme = { ...DEFAULT_BRAND_THEME, ...initialTheme, ...draft }
    return <Card>
        <SectionLabel>Brand Theme</SectionLabel>
        {(['primary', 'secondary', 'accent'] as const).map((key, index) => <PropField key={key}
            label={['Sign background and upholstery', 'Sign lettering and walls', 'Metal accents'][index]}>
            <ColorSwatchInput value={theme[key]} onChange={value => setDraft(current => ({ ...current, [key]: value }))} />
        </PropField>)}
        <Button variant="secondary" onClick={() => { onApply(theme); setDraft({}) }}>Apply room theme</Button>
    </Card>
}
