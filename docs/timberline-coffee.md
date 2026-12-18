# Timberline Coffee: original Blender pack

Editable source: `scripts/assets/timberline-coffee.blend`. The fourteen objects are individually marked as Blender assets. Packed, original material maps keep the source portable; the objects are spread out in the source file for inspection. The library GLBs each have their own centered floor-level origin, in metres.

Rebuild in a new background process, never in an active production scene:

    blender -b --factory-startup -t 4 --python-exit-code 1 -P scripts/build-timberline.py

That builds **14 GLBs**, their transparent WebP gallery renders, the dimensions manifest, and the editable Blender file. Temporary generated texture files are under ignored artifacts. The runtime needs only the GLBs and thumbnails, not Blender, its scripts or source project. All objects, signs, plants, pastry and textures were authored for this pack; no third-party model is included.

## Placement

- glTF coordinate convention: Y up. The booth seat, customer side of the service counters, pastry glazing, machine controls, and plaque lettering face **local -Z**. The staff side of the counters and pastry case is +Z. Espresso controls should face the barista.
- Interior tables and chairs reuse the existing Blender-authored `studio_dining_oval` and `studio_chair_sling`; the latter also faces -Z. Timberline’s booth is 2.30 m wide with a channel-stitched oxblood leather back above its +Z edge. Its leather and welt can be recolored apart from its timber plinth.
- Reuse the order and pickup bars at their actual 1.06 m counter height. The separate back workbench is 0.94 m high. Place the display and machine *on* their respective worktops (explicit height offsets).
- The 0.08 m terrace deck receives two terrace two-tops. Each table has its own opening for a separate 2.28 m parasol. For the room simulation choose the single shaded-set assembly rather than overlapping two collision bounds; both standalone pieces remain available for custom layouts. The room's interior floor uses the native wood finish; no tile, flat interior overlay, or fake counters.
- The pendant is the visible emissive brass fixture, not an analytic light. Set mounting height to suit the room; do not stack a visible procedural fixture on it.
- Plaques are legible from their front. Native furniture, dimensions and mounting defaults survive an editor save/reload.

## Verification

Run the Timberline and compact-home suites under the MCP Jest config. The test reads glTF accessor bounds and upholstered vertex coordinates, checks the actual seat/back direction, gallery thumbnails and dimensions, and issues native MCP placement operations before round-tripping each through the saved-scene format.
