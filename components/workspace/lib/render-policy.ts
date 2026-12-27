import { createContext } from 'react'

// The editor always uses the optimized policy. The isolated review page can
// opt out only when its server explicitly enables controlled A/B benchmarks.
export const SceneRenderOptimizations = createContext(true)
// Undefined selects the measured backend default. Only the review harness
// forces either path for a controlled comparison.
export const OverviewWallBatches = createContext<boolean | undefined>(undefined)

/** Fixture illumination only; retain geometry and daylight when disabled. */
export const SceneLightsEnabled = createContext(true)
