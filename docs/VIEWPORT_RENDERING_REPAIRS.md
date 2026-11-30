Viewport rendering repairs
==========================

Stair openings now subtract cutout triangles from floor / ceiling polygons instead of passing partly out-of-bounds holes to ShapeGeometry. This supports a stair that reaches past the floor's wall inset, boundary notches, overlapping holes and openings that cover a room. The material UV scale and usable landing aisle remain intact. The local scene also passes each source stair's footprint to its ceiling so a ceiling does not cap the opening below the destination floor.

Wall materials refresh their shader program when transparency / depth-write state changes. The Solid shader's opaque alpha define can otherwise remain cached after a direct switch to X-Ray. Opacity-slider changes stay uniform updates. Cutaway / X-Ray inspection materials have mode-specific identities as well.

The existing local Inter font is loaded at the app root, with its variable available to portals and toolbar controls. The fullscreen editor and roof controls use that same font stack, replacing added system-font overrides and avoiding a serif fallback when a generated font family has no loaded face.

Validation: geometric area and raycast tests for edge-crossing, concave, overlapping and covering holes; material-program version tests for Solid / X-Ray / Solid; native WebGL floor and ceiling raycasts in all inspection modes, with a positive aisle hit; direct Solid to X-Ray and Cutaway to X-Ray transitions; and a browser FontFace check confirming Inter is active and loaded. These focused checks also pass against the running local editor with unrelated furniture assets excluded; the isolated release renderer passes the complete scene / roof / stairs regression.
