// Local review fixture. Load with view "eye_level" and call roomSketchReview.capture()
// to use the review camera rather than the default orbit overview.
module.exports = function phase1Bathroom(source, upgraded = true, spacious = true) {
  const document = structuredClone(source);
  const plan = document.projectFloorPlan;
  const floor = plan.floors[0];
  const room = { id: 'bath', label: 'Bathroom', x: 0, z: 0, width: 4.3, depth: 4.2, wallThickness: .15 };
  const finishPalette = { wood: '#AE8152', metal: '#B68C47', upholstery: '#DFD5BC' };
  const item = (type, x, z, rotation, targetWidth, targetDepth, targetHeight, heightOffset = 0) => ({
    id: 'bath-' + type, type, x, z, rotation, targetWidth, targetDepth, targetHeight, heightOffset, scale: 1, finishPalette,
  });
  Object.assign(floor, {
    label: 'Bathroom', order: 0, elevation: 0, visible: true,
    state: {
      rooms: [room], roomHeight: 2.7, lineNodes: [], lineSegments: [], closedShapes: [], annotations: [],
      stairs: [], lights: [], wallDecor: [], outdoorObjects: [], savedViews: [],
      openings: [
        { id: 'east-glazing', roomId: room.id, type: 'window', variant: 'window-sliding', wall: 'east',
          position: 1.75, width: 1.85, height: 1.38, sillHeight: .97, swingDirection: 'inward' },
        { id: 'entry', roomId: room.id, type: 'door', variant: 'door-swing-single', wall: 'south',
          position: 1, width: .85, height: 2.15, sillHeight: 0, swingDirection: 'outward' },
      ],
      // Reference models face -Z. The vanity and mirror face south, the tub faces west.
      furniture: [
        item('commode', 2.46, .45, Math.PI, 1.32, .58, .88),
        item('mirror', 2.46, .20, Math.PI, .86, .085, 1.16, 1.04),
        item('bathtub', 3.58, 1.75, -Math.PI / 2, 1.85, .86, .73),
        item('plant', 3.68, .49, 0, .5, .5, 1.06),
      ],
    },
  });
  Object.assign(plan, { floors: [floor], activeFloorId: floor.id, viewMode: 'single',
    showUnderlay: false, roof: { type: 'none', visible: false } });
  Object.assign(document.sceneConfig, {
    lights: [], showFurniture: true, showLabels: false, fogEnabled: false, weather: 'fair',
    sunToolEnabled: true, sunCompassHeading: 98, sunTimeOfDay: 8.2, ambientIntensity: .45,
    wallRoughness: .4, wallTextured: true, globalFloorMaterial: 'concrete',
    rooms: [{
      roomId: room.id, wallMaterial: upgraded ? 'tile-subway-emerald-gloss-staggered-200' : 'paint',
      wallColor: '#17583F', ceilingColor: '#F7F4EB', floorMaterial: 'concrete',
      wallOverrides: { west: { material: 'paint', color: '#F7F4EB' }, south: { material: 'paint', color: '#F7F4EB' } },
    }],
  });
  // Match the edited dashboard project. Keep the old scene for Phase 1 comparisons.
  if (spacious) {
    Object.assign(room, { width: 5.4, depth: 4.8 });
    floor.state.openings[0].position = 2.42;
    Object.assign(floor.state.openings[1], { isOpen: false, openAmount: 0 });
    const centers = { commode: [2.05, .54], mirror: [2.05, .21], bathtub: [4.48, 2.42], plant: [3.65, .63] };
    for (const fixture of floor.state.furniture) {
      [fixture.x, fixture.z] = centers[fixture.type];
      fixture.targetWidth *= 1.3;
      fixture.targetDepth *= 1.3;
    }
  }
  return document;
};
