import type { Point } from './lib/stairs-constants'
import { roomOpenings } from './lib/shared-openings'
import { Line } from '@react-three/drei'
import { RoomTrim } from './mesh/building-shell'
import type { InspectionMode } from './mesh/inspection-wall'
import { positionedOutdoorObjects, previewOutdoorAnchor, resolveOutdoorAnchor } from './lib/outdoor-anchors'
import { memo } from "react"
import { FurnitureContactShadows } from "./mesh/FurnitureContactShadows"
import { Room3D } from "./3dRoom"
import { LineWalls3D } from "./objects/line-walls-3d"
import { StairsMesh } from "./mesh/stairsMesh"
import { OutdoorObjectMesh } from "./mesh/outdoor-object-mesh"
import type { FloorPlanState } from "./lib/constants"
import type { SceneConfig } from "./lib/scene-config"
import type { RefObject } from "react"
import { LightsLayer } from "./lib/lights/LightsLayer"
import { FurnitureRenderer } from "./FurnitureRenderer"
import { CutoutGuard3D } from "./objects/CutoutGuard"

type FloorGeometryProps = {
    fp: FloorPlanState
    furnitureContactShadows?: boolean
    cfg: SceneConfig
    exportRootRef?: RefObject<any>
    opacity: number
    overlappingIds?: Set<string>
    shadowEligibleIds?: Set<string>
    realLightIds?: Set<string>
    stripRealLightIds?: Set<string>
    cutoutDrawInProgress: boolean
    inspection?: InspectionMode
    xrayOpacity?: number
    selectedId?: string | null
    stairCeilingCutouts?: Point[][]
    outdoorGuide?: ReturnType<typeof previewOutdoorAnchor>
}

function FloorGeometryImpl({
    fp, cfg, exportRootRef, furnitureContactShadows,
    opacity, overlappingIds, shadowEligibleIds, realLightIds, stripRealLightIds, cutoutDrawInProgress, inspection = 'solid', xrayOpacity = 0.3, selectedId, outdoorGuide, stairCeilingCutouts
}: FloorGeometryProps) {
    const transparent = opacity < 1
    const selectedOutdoor = fp.outdoorObjects?.find(item => item.id === selectedId)
    const anchorGuide = outdoorGuide ?? (selectedOutdoor && resolveOutdoorAnchor(selectedOutdoor, fp))

    return (
        <>
            <group ref={exportRootRef}>
                {fp.rooms.map(room => {
                    const roomCfg = cfg.rooms.find(r => r.roomId === room.id)
                    const roomCutouts = (fp.closedShapes ?? [])
                        .filter(sh => sh.cutout?.enabled)
                        .map(sh => sh.nodeIds.map(id => fp.lineNodes.find(n => n.id === id)).filter(Boolean) as { x: number; z: number }[])
                        .filter(poly => poly.length >= 3)

                    const openings = roomOpenings(room, fp.rooms, fp.openings, fp)
                    return (
                        <group key={room.id}>
                        <Room3D
                            room={room}
                            openings={openings}
                            inspection={inspection} xrayOpacity={xrayOpacity}
                            neighbors={fp.rooms}
                            roomHeight={fp.roomHeight}
                            wallColor={roomCfg?.wallColor ?? '#FFFFFF'}
                            wallRoughness={cfg.wallRoughness}
                            wallTextured={cfg.wallTextured}
                            floorMat={roomCfg?.floorMaterial ?? cfg.globalFloorMaterial ?? 'plain'}
                            doorStyle={cfg.doorStyle ?? 'natural'}
                            wallDecor={fp.wallDecor}
                            wallMaterial={roomCfg?.wallMaterial ?? cfg.globalWallMaterial ?? 'paint'}
                            roomWallOverrides={roomCfg?.wallOverrides}
                            exteriorMaterial={roomCfg?.exteriorWallMaterial}
                            opacity={opacity}
                            transparent={transparent}
                            cutouts={roomCutouts}
                        />
                        {inspection === 'solid' && <RoomTrim room={room} height={fp.roomHeight} openings={openings}
                            baseboard={roomCfg?.baseboardColor} ceiling={roomCfg?.ceilingColor} neighbors={fp.rooms} ceilingCutouts={stairCeilingCutouts} />}
                        </group>
                    )
                })}
                <LightsLayer
                    fp={fp}
                    shadowEligibleIds={shadowEligibleIds}
                    realLightIds={realLightIds}
                    stripRealLightIds={stripRealLightIds}
                    opacity={opacity}
                    transparent={transparent}
                />
                {positionedOutdoorObjects(fp).map((o, index) => (
                    <group key={o.id} userData={{ workspaceId: o.id }}>
                        <OutdoorObjectMesh obj={o} opacity={opacity} transparent={transparent}
                            elevation={resolveOutdoorAnchor(o, fp)?.y ?? 0} stackIndex={index} />
                    </group>
                ))}
                <LineWalls3D
                    fp={fp}
                    inspection={inspection} xrayOpacity={xrayOpacity}
                    wallRoughness={cfg.wallRoughness}
                    wallColor="#FFFFFF"
                    wallMaterial={cfg.globalWallMaterial ?? 'paint'}
                    floorMaterial={cfg.globalFloorMaterial ?? 'plain'}
                    doorStyle={cfg.doorStyle ?? 'natural'}
                    closedShapes={fp.closedShapes}
                    roomSceneConfigs={cfg.rooms}
                    opacity={opacity}
                    transparent={transparent}
                    cutoutDrawInProgress={cutoutDrawInProgress}
                />
                {(fp.closedShapes ?? []).filter(shape => shape.cutout?.guard?.enabled &&
                    !fp.lineSegments.some(segment => segment.nodeIds.some(id => shape.nodeIds.includes(id))))
                    .map(shape => <CutoutGuard3D key={shape.id} shape={shape} nodesById={new Map(fp.lineNodes.map(node => [node.id, node]))}
                        wallMaterial={cfg.globalWallMaterial ?? 'paint'} wallColor="#292e30" wallRoughness={cfg.wallRoughness}
                        height={fp.roomHeight} opacity={opacity} transparent={transparent}
                    />)}
            </group>
            {furnitureContactShadows && cfg.showFurniture !== false && !transparent && inspection !== 'xray' && <FurnitureContactShadows fp={fp} />}
            {anchorGuide && <Line color="#4766AF" lineWidth={2} dashed dashSize={0.09} gapSize={0.06}
                points={[[anchorGuide.from.x, 0.16, anchorGuide.from.z], [anchorGuide.x, Math.max(0.26, anchorGuide.y), anchorGuide.z]]}
                raycast={() => {}} />}
            {cfg.showFurniture !== false && (fp.furniture ?? []).map(f => (
                <group key={f.id} userData={{ workspaceId: f.id }}>
                    <FurnitureRenderer
                        f={f}
                        opacity={opacity}
                        transparent={transparent}
                        overlapping={overlappingIds?.has(f.id)}
                    />
                </group>
            ))}
            {cfg.showFurniture !== false && (fp.stairs ?? []).map(s => {
                const anchorSeg = s.anchorSegmentId
                    ? fp.lineSegments?.find(seg => seg.id === s.anchorSegmentId)
                    : undefined
                const effectiveHeight = anchorSeg?.height ?? fp.roomHeight
                return (
                    <group key={s.id} userData={{ workspaceId: s.id }}>
                        <StairsMesh s={s} roomHeight={effectiveHeight} opacity={opacity} transparent={transparent} />
                    </group>
                )
            })}
        </>
    )
}

export const FloorGeometry = memo(FloorGeometryImpl)
