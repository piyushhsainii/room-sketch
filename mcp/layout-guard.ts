import type { DesignDocument } from './document';
import { checkLayout, type Issue } from './scene-inspection';
import { McpToolError } from './errors';

export function guardLayout(before: DesignDocument, after: DesignDocument) {
  const identity = (issue: Issue) => JSON.stringify([issue.floor_id, issue.rule, [...issue.entity_ids].sort()]);
  const previous = checkLayout(before);
  const next = checkLayout(after);
  const known = new Set(previous.issues.filter(issue => issue.severity === 'error').map(identity));
  const introduced = next.issues.filter(issue => issue.severity === 'error' && !known.has(identity(issue)));
  if (introduced.length || next.truncated) throw new McpToolError('layout_blocked',
    'Resolve the blocking layout issues and preview again.', { issues: introduced, truncated: next.truncated });
  return next;
}
