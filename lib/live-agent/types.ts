import type { ObservedSummary } from './continuity-validation';
export const runPhases = ['preparing','building','validating','preview_ready','saving','saved','needs_attention','conflict','inactive'] as const;
export type RunPhase = typeof runPhases[number];
export type AgentRun = { id: string; project_id: string | null; base_revision: string | null; phase: RunPhase;
 sequence: number; checkpoint_version: number; committed_revision: string | null; created_at: string; updated_at: string; expires_at: string };
export type RunEvent = { run_id: string; sequence: number; phase: RunPhase; checkpoint_version?: number; committed_revision?: string; created_at?: string; observed_summary?: ObservedSummary | null; decision_summary?: string | null };
export const phaseLabel = (phase: RunPhase) => ({ preparing:'Preparing',building:'Building',validating:'Validating',preview_ready:'Preview ready',saving:'Saving',saved:'Saved',needs_attention:'Needs attention',conflict:'Save conflict',inactive:'Inactive' })[phase];
export const liveAgentClientEnabled = process.env.NEXT_PUBLIC_LIVE_AGENT_SYNC === 'true';
