import { reconcileCheckpoint, type CheckpointRead, type LiveCheckpoint } from './checkpoint-types';

type Options = {
  read: (after: number, signal: AbortSignal) => Promise<CheckpointRead>;
  apply: (checkpoint: LiveCheckpoint) => void;
  error?: (error: unknown) => void;
  healthy?: () => void;
  initial?: LiveCheckpoint | null;
};

/** A single in-flight read; notifications are hints, authenticated reads are authoritative. */
export class CheckpointFollower {
  private current: LiveCheckpoint | null;
  private wanted = 0;
  private epoch = 0;
  private controller: AbortController | null = null;
  private hidden = false;
  private stopped = false;
  constructor(private options: Options) { this.current = options.initial ?? null; }

  refresh(version = 0) {
    if (this.stopped) return;
    this.wanted = Math.max(this.wanted, version);
    this.epoch++;
    void this.drain();
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden;
    if (hidden) this.controller?.abort();
    else this.refresh();
  }

  stop() { this.stopped = true; this.controller?.abort(); }

  private async drain() {
    if (this.hidden || this.stopped || this.controller) return;
    const controller = new AbortController();
    this.controller = controller;
    const epoch = this.epoch;
    let retry = false;
    try {
      const result = await this.options.read(this.current?.version ?? 0, controller.signal);
      if (controller.signal.aborted || this.hidden || this.stopped) return;
      this.options.healthy?.();
      // A newer version was announced during a slow read. Fetch latest before painting.
      const stale = result.version < this.wanted;
      retry = stale && epoch !== this.epoch;
      if (!stale && result.checkpoint && result.checkpoint.version > (this.current?.version ?? 0)) {
        this.current = reconcileCheckpoint(this.current, result.checkpoint);
        this.options.apply(this.current);
      }
    } catch (error) {
      if (!controller.signal.aborted && !this.stopped) this.options.error?.(error);
    } finally {
      this.controller = null;
      if (!this.hidden && !this.stopped && (retry || epoch !== this.epoch)) void this.drain();
    }
  }
}

export async function fetchCheckpoint(runId: string, after: number, signal: AbortSignal): Promise<CheckpointRead> {
  const response = await fetch(`/api/live-agent/checkpoints/${encodeURIComponent(runId)}?after=${after}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]), credentials: 'same-origin', cache: 'no-store',
  });
  if (!response.ok) throw new Error(response.status === 404 ? 'Draft unavailable.' : 'Could not refresh the draft. Retrying.');
  return response.json();
}
