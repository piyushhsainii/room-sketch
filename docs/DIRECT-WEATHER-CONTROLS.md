# Direct sunlight and weather controls

The compact control now edits scene state directly. Drag the compass to rotate sunlight; arrow keys adjust by 1 degree (Shift by 15), Home resets north, and double-click also resets north. The clock opens minute-precise time and sunlight-temperature settings. The day-part segment selects Morning, Midday, Late day or Night. The weather segment selects Fair, Cloudy, Rain or Snow. The previous SunScenePanel is no longer rendered by the editor.

Every valid edit activates scene sunlight automatically. Temperature uses Kelvin, with an Auto option that restores time-dependent sunlight colour. Changes are throttled to 80ms while dragging and flushed on release. Optimistic control values stay visible until the parent acknowledges them. Existing scene settings and project data are preserved.

SceneConfig adds optional weather and sunTemperatureK fields. Omitted fields retain the legacy fair atmosphere and automatic sunlight colour. Existing editor-snapshot storage preserves both fields without a database migration. Weather changes sunlight/environment strength, sky colour and atmospheric haze. Rain and snow render outdoors, outside the model footprint; particle counts are capped at 72/144/240 and animation at 12/18/24 fps by quality. Reduced-motion preferences stop animation. These are scene presets, not a live weather forecast.

The sun's target is now an actual scene object, so compass direction aims relative to the building's centre. Shader preparation also tracks fog and environment shader families, avoiding unprepared atmospheric shader changes. Model geometry/material quality is unchanged by weather selection.

Validation: 37 targeted tests, TypeScript and targeted ESLint pass. An isolated guest-workspace browser test verified dragging beyond the compass, keyboard rotation, 11:50 time, 3000 K, all weather choices, persisted reload, and 390px mobile layout/visibility. Test artifacts remain ignored under artifacts/direct-weather. No saved user project was modified by the tests.
