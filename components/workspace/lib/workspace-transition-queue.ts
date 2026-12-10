type Update = { key?: string; apply: () => void };
/** Latest selection wins within its control; independent controls retain their order. */
export function coalesceWorkspaceUpdate(pending: Update[], next: Update): Update[] {
    return [...pending.filter(update => next.key === undefined || update.key !== next.key), next];
}
