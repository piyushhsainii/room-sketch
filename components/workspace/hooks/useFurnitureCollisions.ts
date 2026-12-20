// lib/useFurnitureCollisions.ts
//
// Live overlap detection, driven from handleMouseMove while a furniture
// piece is being dragged. Visual-warning-only (per design doc step 1):
// this never blocks or reverts a drag, it just returns the set of ids that
// should render with a red outline/tint this frame.

import { useRef, useCallback } from "react";
import type { FloorPlanState } from "../lib/constants";
import { body, conflict, floorCover, intersectsSweep, swings, type Body, segmentBox } from '../lib/design-geometry';
import { physicalOpenings, physicalWallPanels } from '../lib/physical-walls';
import { furnitureToRect } from '../lib/collision';

function structure(fp: FloorPlanState) {
  const panels = physicalWallPanels(fp).map(w => ({ ...w, box: segmentBox(w.a, w.b, w.thickness) }));
  const doors = physicalOpenings(fp).flatMap(frame => swings(frame).map(points => ({ op: frame.opening, points })));
  return { panels, doors };
}

export function liveConflicts(fp: FloorPlanState, draggedId: string, x: number, z: number, fixed = structure(fp)) {
  const ids = new Set<string>();
  const furniture = fp.furniture.find(f => f.id === draggedId);
  const stair = fp.stairs.find(s => s.id === draggedId);
  if ((!furniture && !stair) || (furniture && floorCover(furniture.type))) return ids;
  const dragged: Body = furniture ? body({ ...furniture, x, z }, fp) : {
    id: draggedId, type: 'stairs', bottom: 0, top: fp.roomHeight,
    box: furnitureToRect(x + stair!.width / 2, z + stair!.depth / 2, -stair!.rotation, { w: stair!.width, d: stair!.depth }),
  };
  const flag = (id: string) => { ids.add(draggedId); ids.add(id); };
  for (const other of fp.furniture) {
    if (other.id !== draggedId && conflict(dragged, body(other, fp))) flag(other.id);
  }
  for (const s of fp.stairs) {
    const box = furnitureToRect(s.x + s.width / 2, s.z + s.depth / 2, -s.rotation, { w: s.width, d: s.depth });
    if (conflict(dragged, { id:s.id, type:'stairs', bottom:0, top:fp.roomHeight, box })) flag(s.id);
  }
  for (const w of fixed.panels) {
    if (!w.owners.includes(dragged.host ?? '') && conflict(dragged, { ...w, type:'wall' })) flag(w.id);
  }
  for (const { op, points } of fixed.doors) {
    if (dragged.bottom >= op.height + op.sillHeight || dragged.top <= op.sillHeight) continue;
    if (Math.hypot(points[0].x - dragged.box.cx, points[0].z - dragged.box.cz) > op.width + Math.hypot(dragged.box.hw, dragged.box.hd)) continue;
    if (intersectsSweep(points, dragged.box)) flag(op.id);
  }
  return ids;
}

export function useFurnitureCollisions() {
  const cache = useRef<{ fp: FloorPlanState; fixed: ReturnType<typeof structure> } | null>(null);
  // Cache of ids currently flagged as overlapping, so the caller can diff
  // against last frame and only trigger a redraw when the set changes.
  const overlappingRef = useRef<Set<string>>(new Set());

  /**
   * Call this on every handleMouseMove while furnitureDragRef.current is set.
   * Returns the updated set of overlapping ids (includes both the dragged
   * piece and whatever it's overlapping with).
   */
  const checkCollisions = useCallback(
    (
      fp: FloorPlanState,
      draggedId: string,
      proposedX: number,
      proposedZ: number,
    ): Set<string> => {
      const last = cache.current?.fp;
      if (!last || last.rooms !== fp.rooms || last.openings !== fp.openings || last.lineNodes !== fp.lineNodes ||
          last.lineSegments !== fp.lineSegments || last.roomHeight !== fp.roomHeight) cache.current = { fp, fixed: structure(fp) };
      const next = liveConflicts(fp, draggedId, proposedX, proposedZ, cache.current?.fixed);
      overlappingRef.current = next;
      return next;
    },
    [],
  );

  const clear = useCallback(() => {
    overlappingRef.current = new Set();
  }, []);

  /**
   * Cheap set-equality check against the last computed overlap set —
   * callers should use this (backed by overlappingRef, not React state)
   * to decide whether to re-render, since it's always current even
   * inside a stale useCallback closure.
   */
  const hasChanged = useCallback(
    (newSet: Set<string>, prevSet: Set<string>): boolean => {
      if (newSet.size !== prevSet.size) return true;
      for (const id of newSet) if (!prevSet.has(id)) return true;
      return false;
    },
    [],
  );

  return { checkCollisions, overlappingRef, clear, hasChanged };
}
