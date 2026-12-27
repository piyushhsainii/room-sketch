import { FurnitureTabContext, type FurnitureTab } from './FurnitureFinish'
import tokens from '../assets/asset-library.tokens.module.css'
import { X } from 'lucide-react'
import { Html } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Box3, Box3Helper, Group, Object3D, Raycaster, Vector2, Vector3 } from 'three'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import type { FloorPlanState } from './lib/constants'
import { FURNITURE_SIZE_MULTIPLIER } from './lib/custom-furniture'
import { workspaceObjectBounds } from './lib/workspace-object-bounds'

type TransformMode = 'translate' | 'rotate' | 'scale'
export const INTERACTION_GUIDE_LAYER = 1
const transformModes = [
    { mode: 'translate', label: 'Move' },
    { mode: 'rotate', label: 'Rotate' },
    { mode: 'scale', label: 'Resize' },
] as const

type Pick = { id: string; object: Object3D }

function pickObject(root: Group, floor: Group, raycaster: Raycaster): Pick | null {
    for (const hit of raycaster.intersectObject(root)) {
        let target: Object3D | undefined
        let activeFloor = false
        let object: Object3D | null = hit.object
        while (object && object !== root) {
            if (!object.visible || object.userData.workspaceIgnorePicking) break
            if (!target && typeof object.userData.workspaceId === 'string') target = object
            if (object === floor) activeFloor = true
            object = object.parent
        }
        if (object === root) {
            return target && activeFloor ? { id: target.userData.workspaceId, object: target } : null
        }
    }
    return null
}

export function InteractiveScene({ geometry, activeFloor, panelPortal, fp, selectedId, panel, onSelect, onChange, onTransformActivity }: {
    geometry: RefObject<Group | null>
    activeFloor: RefObject<Group | null>
    panelPortal?: RefObject<HTMLDivElement | null>
    fp: FloorPlanState
    selectedId?: string | null
    panel?: ReactNode
    onSelect: (id: string | null) => void
    onChange?: (update: (current: FloorPlanState) => FloorPlanState) => void
    onTransformActivity?: (active: boolean) => void
}) {
    const { gl, camera, size, invalidate } = useThree()
    useEffect(() => () => onTransformActivity?.(false), [onTransformActivity])
    const [selection, setSelection] = useState<Pick | null>(null)
    const [mode, setMode] = useState<FurnitureTab>('catalog')
    const [transforming, setTransforming] = useState(false)
    const hovered = useRef<Pick | null>(null)
    const gesture = useRef<{ id: number; x: number; y: number; moved: boolean; target: string | null } | null>(null)
    const anchor = useRef<Group>(null)
    const dialog = useRef<HTMLDivElement>(null)
    const selectedBox = useMemo(() => new Box3Helper(new Box3(), '#2563eb'), [])
    const hoverBox = useMemo(() => new Box3Helper(new Box3(), '#60a5fa'), [])
    const selectedObject = selection?.id === selectedId ? selection?.object : undefined
    const furniture = fp.furniture?.find(item => item.id === selectedId)
    const outdoor = fp.outdoorObjects?.find(item => item.id === selectedId)
    const stairs = fp.stairs?.find(item => item.id === selectedId && !item.anchorSegmentId)
    const canTransform = !!(selectedObject && onChange && (furniture || outdoor || stairs))
    const panelWidth = Math.min(furniture ? 372 : 304, size.width - 16)
    const closePanel = () => {
        setSelection(null)
        onSelect(null)
    }

    // Edits can replace a tagged mesh with a group, or remove it entirely.
    useLayoutEffect(() => {
        if (!selectedObject || !selectedId || !activeFloor.current) return
        for (let candidate: Object3D | null = selectedObject; candidate?.visible; candidate = candidate.parent) {
            if (candidate === activeFloor.current) return
        }
        let replacement: Object3D | undefined
        activeFloor.current.traverseVisible(object => {
            if (object.userData.workspaceId === selectedId) replacement ??= object
        })
        if (replacement) setSelection({ id: selectedId, object: replacement })
        else onSelect(null)
    })

    useEffect(() => {
        const canvas = gl.domElement
        const raycaster = new Raycaster()
        const pointer = new Vector2()
        function pick(event: PointerEvent) {
            if (!geometry.current || !activeFloor.current) return null
            const rect = canvas.getBoundingClientRect()
            const x = (event.clientX - rect.left) / rect.width
            const y = (event.clientY - rect.top) / rect.height
            if (x < 0 || x > 1 || y < 0 || y > 1) return null
            geometry.current.updateMatrixWorld(true)
            camera.updateMatrixWorld()
            raycaster.setFromCamera(pointer.set(x * 2 - 1, 1 - y * 2), camera)
            return pickObject(geometry.current, activeFloor.current, raycaster)
        }
        function clearHover() {
            if (hovered.current) invalidate()
            hovered.current = null
            canvas.style.cursor = ''
        }
        function onDown(event: PointerEvent) {
            if (event.button !== 0 || !event.isPrimary) return
            gesture.current = {
                id: event.pointerId, x: event.clientX, y: event.clientY,
                moved: false, target: pick(event)?.id ?? null,
            }
        }
        function onMove(event: PointerEvent) {
            const start = gesture.current
            if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 5) {
                start.moved = true
            }
            if (event.buttons !== 0 || event.pointerType === 'touch') {
                clearHover()
                return
            }
            const next = pick(event)
            if (next?.object !== hovered.current?.object) invalidate()
            hovered.current = next
            canvas.style.cursor = hovered.current ? 'pointer' : ''
        }
        function onUp(event: PointerEvent) {
            const start = gesture.current
            if (start?.id !== event.pointerId || event.button !== 0) return
            gesture.current = null
            if (start.moved || Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 5) return
            const hit = pick(event)
            if ((hit?.id ?? null) !== start.target) return
            setSelection(hit)
            if (hit?.id !== selectedId) setMode('catalog')
            onSelect(hit?.id ?? null)
        }
        function onCancel() {
            gesture.current = null
            clearHover()
        }
        canvas.addEventListener('pointerdown', onDown, true)
        canvas.addEventListener('pointermove', onMove, true)
        canvas.addEventListener('pointerup', onUp, true)
        canvas.addEventListener('pointerleave', clearHover)
        canvas.addEventListener('pointercancel', onCancel)
        return () => {
            canvas.removeEventListener('pointerdown', onDown, true)
            canvas.removeEventListener('pointermove', onMove, true)
            canvas.removeEventListener('pointerup', onUp, true)
            canvas.removeEventListener('pointerleave', clearHover)
            canvas.removeEventListener('pointercancel', onCancel)
            onCancel()
        }
    }, [activeFloor, camera, geometry, gl, invalidate, onSelect, selectedId])

    useEffect(() => {
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || !selectedObject || event.defaultPrevented) return
            setSelection(null)
            onSelect(null)
        }
        window.addEventListener('keydown', closeOnEscape)
        return () => window.removeEventListener('keydown', closeOnEscape)
    }, [onSelect, selectedObject])

    useEffect(() => {
        const wasEnabled = camera.layers.isEnabled(INTERACTION_GUIDE_LAYER)
        camera.layers.enable(INTERACTION_GUIDE_LAYER)
        for (const helper of [hoverBox, selectedBox]) {
            if (!Array.isArray(helper.material)) {
                helper.material.depthTest = false
                helper.material.depthWrite = false
            }
            helper.renderOrder = 1000
            helper.visible = false
            helper.layers.set(INTERACTION_GUIDE_LAYER)
        }
        return () => {
            if (!wasEnabled) camera.layers.disable(INTERACTION_GUIDE_LAYER)
            hoverBox.dispose()
            selectedBox.dispose()
        }
    }, [camera, hoverBox, selectedBox])

    useFrame(() => {
        function updateOutline(helper: Box3Helper, object?: Object3D | null) {
            if (!object?.parent) {
                helper.visible = false
                return
            }
            helper.box.copy(workspaceObjectBounds(object))
            helper.visible = !helper.box.isEmpty()
            if (helper.visible) helper.box.expandByScalar(0.012)
        }
        updateOutline(selectedBox, selectedObject)
        updateOutline(hoverBox, hovered.current?.id === selectedId ? null : hovered.current?.object)
        if (anchor.current && selectedBox.visible) {
            selectedBox.box.getCenter(anchor.current.position)
            anchor.current.updateMatrixWorld()
        }
    })

    const worldPoint = useMemo(() => new Vector3(), [])
    return <>
        <primitive object={hoverBox} />
        <primitive object={selectedBox} />
        {canTransform && selectedObject && mode !== "catalog" && mode !== "finish" && <ObjectGizmo
            key={selectedId}
            object={selectedObject}
            mode={!furniture && mode === 'scale' ? 'translate' : mode}
            furniture={furniture}
            outdoor={outdoor}
            stairs={stairs}
            roomHeight={fp.roomHeight}
            onChange={onChange!}
            onDrag={dragging => {
                if (dragging) gesture.current = null
                setTransforming(dragging)
                onTransformActivity?.(dragging)
            }}
        />}
        {selectedObject && panel && panelWidth > 0 && <group ref={anchor}>
            <Html portal={panelPortal?.current ? panelPortal as RefObject<HTMLElement> : undefined} zIndexRange={[10, 1]}
                calculatePosition={(object, view, viewport) => {
                    const point = worldPoint.setFromMatrixPosition(object.matrixWorld).project(view)
                    const x = (point.x + 1) * viewport.width / 2
                    const y = (1 - point.y) * viewport.height / 2
                    const height = dialog.current?.offsetHeight ?? 0
                    const rightSpace = viewport.width - x
                    const side = Math.max(rightSpace, x)
                    const gap = Math.max(20, Math.min(94, side - panelWidth - 8))
                    const left = rightSpace >= x ? x + gap : x - gap - panelWidth
                    return [
                        Math.max(8, Math.min(left, viewport.width - panelWidth - 8)),
                        Math.max(8, Math.min(y - 28, viewport.height - height - 8)),
                    ]
                }}>
                <div ref={dialog} role="dialog" aria-label="Object properties"
                    onWheel={event => event.stopPropagation()}
                    className={tokens.tokens + " pointer-events-auto flex flex-col overflow-hidden rounded-xl border border-(--asset-line) bg-(--asset-paper) text-(--asset-ink) shadow-xl"}
                    style={{ width: panelWidth, maxHeight: Math.min(furniture ? 540 : 410, size.height - 70), visibility: transforming ? 'hidden' : 'visible' }}>
                    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-neutral-200 px-2 py-1.5">
                        <div className="flex flex-1 flex-wrap items-center justify-between" aria-label="Object tools">
                            {canTransform && [...(furniture ? [{mode:'catalog', label:'Catalog'}, {mode:'finish', label:'Finish'}] as const : []), ...transformModes].filter(tool => furniture || tool.mode !== 'scale').map(tool => (
                                <button key={tool.mode} type="button" aria-pressed={mode === tool.mode} onClick={() => setMode(mode === tool.mode ? "catalog" : tool.mode)}
                                    className="cursor-pointer rounded-md px-1.5 py-2 text-xs font-medium hover:bg-(--asset-well) aria-pressed:bg-(--asset-ink) aria-pressed:text-white">
                                    {tool.label}
                                </button>
                            ))}
                        </div>
                        <button type="button" aria-label="Close object properties" onClick={closePanel}
                            className="rounded-md px-2 py-1 text-base leading-none hover:bg-neutral-100"><X size={16} /></button>
                    </div>
                    <FurnitureTabContext.Provider value={mode}>
                        <div key={selectedId + mode} className="flex min-h-0 flex-col overflow-y-auto overscroll-contain">{panel}</div>
                    </FurnitureTabContext.Provider>
                </div>
            </Html>
        </group>}
    </>
}

type UpdateFloor = (update: (current: FloorPlanState) => FloorPlanState) => void

function ObjectGizmo({ object, mode, furniture, outdoor, stairs, roomHeight, onChange, onDrag }: {
    object: Object3D
    mode: TransformMode
    furniture?: FloorPlanState['furniture'][number]
    outdoor?: NonNullable<FloorPlanState['outdoorObjects']>[number]
    stairs?: NonNullable<FloorPlanState['stairs']>[number]
    roomHeight: number
    onChange: UpdateFloor
    onDrag: (dragging: boolean) => void
}) {
    const { camera, gl, controls, scene, invalidate } = useThree()
    const orbit = controls as { enabled: boolean } | null
    const events = useRef({ onChange, onDrag })
    useLayoutEffect(() => { events.current = { onChange, onDrag } }, [onChange, onDrag])

    useLayoutEffect(() => {
        const item = furniture ?? outdoor ?? stairs
        if (!item) return
        const canvas = gl.domElement
        // The scene wrapper is at the origin. Use a separate pivot so that
        // dragging can preview changes without writing a floor update per frame.
        const pivot = new Object3D()
        const getFurnitureFrame = () => furniture
            ? object.children.find(child => child.visible && child.userData.workspaceFurnitureAxes)
            : undefined
        const initialPosition = new Vector3(
            item.x + (stairs ? stairs.width / 2 : 0),
            furniture?.heightOffset ?? 0,
            item.z + (stairs ? stairs.depth / 2 : 0),
        )
        let initialRotation = getFurnitureFrame()?.rotation.y ?? item.rotation
        pivot.position.copy(initialPosition)
        pivot.rotation.y = initialRotation
        pivot.updateMatrixWorld()
        const inversePivot = pivot.matrix.clone().invert()
        const originalMatrix = object.matrix.clone()
        const originalAutoUpdate = object.matrixAutoUpdate
        const measured = new Vector3()
        const control = new TransformControls(camera, canvas)
        const helper = control.getHelper()
        helper.userData.workspaceTransformGuide = true
        // The controls need the pivot in the scene graph to evaluate local axes.
        scene.add(pivot, helper)
        control.attach(pivot)
        control.setMode(mode)
        control.setSpace(mode === 'translate' ? 'world' : 'local')
        control.setSize(0.75)
        control.showX = control.showZ = mode !== 'rotate'
        control.showY = mode !== 'translate' || !!furniture
        invalidate()
        let dragging = false
        let changed = false

        function resetPreview() {
            object.matrixAutoUpdate = originalAutoUpdate
            object.matrix.copy(originalMatrix)
            object.matrixWorldNeedsUpdate = true
        }
        function begin() {
            const frame = getFurnitureFrame()
            if (frame && mode === 'scale') workspaceObjectBounds(frame, pivot).getSize(measured)
            dragging = true
            changed = false
            if (orbit) orbit.enabled = false
            events.current.onDrag(true)
        }
        function preview() {
            changed = true
            if (mode === 'translate' && furniture) {
                pivot.position.y = Math.max(0, Math.min(roomHeight, pivot.position.y))
            }
            for (const axis of ['x', 'y', 'z'] as const) {
                pivot.scale[axis] = Math.max(0.05, Math.min(20, pivot.scale[axis]))
            }
            pivot.updateMatrix()
            object.matrixAutoUpdate = false
            object.matrix.multiplyMatrices(pivot.matrix, inversePivot).multiply(originalMatrix)
            object.matrixWorldNeedsUpdate = true
        }
        function finish() {
            if (!dragging) return
            dragging = false
            resetPreview()
            if (orbit) orbit.enabled = true
            events.current.onDrag(false)
            if (!changed) return

            const { x, y, z } = pivot.position
            // A Y-only gizmo can express angles outside the Euler Y range.
            const yaw = Math.atan2(2 * pivot.quaternion.y * pivot.quaternion.w, 1 - 2 * pivot.quaternion.y ** 2)
            const turn = Math.PI * 2
            const delta = (yaw - initialRotation) * (furniture ? -1 : 1)
            const rotation = ((item!.rotation + delta) % turn + turn) % turn
            events.current.onChange(current => {
                if (furniture) {
                    const scale = furniture.scale ?? 1
                    const resize = mode === 'scale'
                    return { ...current, furniture: current.furniture.map(entry => entry.id === furniture.id ? {
                        ...entry,
                        ...(mode === 'translate' && { x, z, heightOffset: y }),
                        ...(mode === 'rotate' && { rotation }),
                        ...(resize && measured.x > 0 && pivot.scale.x !== 1 && { targetWidth: measured.x * pivot.scale.x / scale / FURNITURE_SIZE_MULTIPLIER }),
                        ...(resize && measured.y > 0 && pivot.scale.y !== 1 && { targetHeight: measured.y * pivot.scale.y / scale }),
                        ...(resize && measured.z > 0 && pivot.scale.z !== 1 && { targetDepth: measured.z * pivot.scale.z / scale / FURNITURE_SIZE_MULTIPLIER }),
                    } : entry) }
                }
                if (outdoor) return { ...current, outdoorObjects: current.outdoorObjects?.map(entry =>
                    entry.id === outdoor.id ? { ...entry, ...(mode === 'rotate' ? { rotation } : { x, z }) } : entry) }
                return { ...current, stairs: current.stairs?.map(entry =>
                    entry.id === stairs?.id ? { ...entry, ...(mode === 'rotate' ? { rotation } : { x: x - entry.width / 2, z: z - entry.depth / 2 }) } : entry) }
            })
        }
        function cancel() {
            if (!dragging) return
            changed = false
            control.pointerUp(new PointerEvent('pointerup', { button: 0 }))
            pivot.position.copy(initialPosition)
            pivot.rotation.set(0, initialRotation, 0)
            pivot.scale.setScalar(1)
        }
        function syncFurnitureAxes() {
            if (dragging) return
            const rotation = getFurnitureFrame()?.rotation.y ?? item!.rotation
            if (rotation === initialRotation) return
            initialRotation = rotation
            pivot.rotation.y = rotation
            pivot.updateMatrixWorld()
            inversePivot.copy(pivot.matrix).invert()
            helper.updateMatrixWorld(true)
        }
        canvas.addEventListener('pointerdown', syncFurnitureAxes, true)
        const redraw = () => invalidate()
        control.addEventListener('change', redraw)
        control.addEventListener('mouseDown', begin)
        control.addEventListener('objectChange', preview)
        control.addEventListener('mouseUp', finish)
        canvas.addEventListener('pointercancel', cancel)
        return () => {
            cancel()
            canvas.removeEventListener('pointerdown', syncFurnitureAxes, true)
            canvas.removeEventListener('pointercancel', cancel)
            scene.remove(pivot, helper)
            invalidate()
            control.dispose()
        }
    }, [camera, furniture, gl, invalidate, mode, object, orbit, outdoor, roomHeight, scene, stairs])

    return null
}
