'use client'
import { useMemo } from 'react'
import type { ProjectFloorPlan } from '../workspace/lib/floor-data'
import { reviewArchitecture } from '../workspace/lib/architecture-review'

export function ReviewRepairControls({ plan, onRepair }: { plan: ProjectFloorPlan; onRepair: () => void }) {
    const findings = useMemo(() => reviewArchitecture(plan), [plan])
    const repairable = findings.filter(f => f.openingPatch || f.revealRoof).length
    return <details style={{ position: 'relative', fontSize: 12 }}>
        <summary style={{ cursor: 'pointer', padding: '10px 12px', border: '1px solid #D8CEC1', borderRadius: 10 }}>
            Review & repair{findings.length ? ` (${findings.length})` : ' ✓'}
        </summary>
        <div style={{ position: 'absolute', top: 44, left: 0, width: 330, maxHeight: '65vh', overflowY: 'auto', zIndex: 100, padding: 16,
            background: '#FBF8F2', border: '1px solid #D8CEC1', borderRadius: 12, boxShadow: '0 12px 32px #0002' }}>
            <strong>Automatic door and roof checks</strong>
            <p>Checks every floor, shared-wall door access, door states and configured roof visibility. Results refresh as you edit.</p>
            {findings.length ? <ul>{findings.map((f, i) => <li key={f.entityId + f.code + i} style={{ marginBottom: 8 }}>{f.message}{!f.openingPatch && !f.revealRoof ? ' Manual review needed.' : ''}</li>)}</ul> : <p>No architectural issues found.</p>}
            <button disabled={!repairable} onClick={onRepair} style={{ padding: 9, border: '1px solid #D8CEC1', borderRadius: 8 }}>
                Apply {repairable} safe repair{repairable === 1 ? '' : 's'}
            </button>
            <p>Repairs update this draft. Use Save Floor Plan to persist them. Furniture clearances are also reviewed by MCP.</p>
        </div>
    </details>
}
