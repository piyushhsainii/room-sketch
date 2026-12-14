import { positionedFurniture } from '@/components/workspace/lib/indoor-anchors';
import type { DesignDocument } from './document';
import { pointInPolygon, zones } from './scene-inspection';

export function stylingReview(document: DesignDocument) {
  return document.projectFloorPlan.floors.flatMap(({id, state}) => {
    const placed = state.furniture.map(f => positionedFurniture(f, state));
    return zones(state).flatMap(room => {
      const pieces = placed.filter(item => pointInPolygon(item, room.polygon));
      const has = (pattern: RegExp) => pieces.some(p => pattern.test(p.type));
      const missing: string[] = [];
      const bedroom = /bedroom|bed room|nursery/i.test(room.name);
      const living = /living|lounge|family room/i.test(room.name);
      if (bedroom) {
        if (!has(/^(studio_)?bed_/)) missing.push('bed');
        if (!has(/wardrobe|closet/)) missing.push('wardrobe or connected closet');
        if (!has(/side_table|nightstand|bedside/)) missing.push('bedside surface');
      }
      if (living || has(/^sofa/)) {
        if (!has(/^sofa|armchair|lounge_recliner/)) missing.push('seating');
        if (!has(/coffee_table|pouf_tray/)) missing.push('coffee table');
        if (!has(/rug/)) missing.push('area rug');
      }
      if (/dining/i.test(room.name) || has(/dining_(?!banquette)/)) {
        if (!has(/dining_(?!banquette)/)) missing.push('dining table');
        if (!has(/^chair$|studio_chair_|banquette/)) missing.push('dining seating');
      }
      if (bedroom || living) {
        if (!has(/decor_books|decor_frame|decor_bowl|decor_celadon/)) missing.push('personal objects on a supporting surface');
        if (!state.wallDecor.some(w => w.roomId === room.id && w.type === 'painting') && !has(/decor_frame/)) missing.push('art or framed print');
      }
      return missing.length ? [{floor_id: id, room_id: room.id, room: room.name, consider: missing}] : [];
    });
  });
}
