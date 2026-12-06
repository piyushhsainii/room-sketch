import { createContext } from 'react'

// The editor always uses the optimized policy. The isolated review page can
// opt out only when its server explicitly enables controlled A/B benchmarks.
export const SceneRenderOptimizations = createContext(true)

/** Fixture illumination only; retain geometry and daylight when disabled. */
export const SceneLightsEnabled = createContext(true)
