export type RevisionSource = 'editor' | 'mcp';
export type RevisionAction = 'added' | 'modified' | 'removed';

export interface RevisionEntityChange {
  floor_id: string;
  kind: string;
  id: string;
  action: RevisionAction;
}

export interface RevisionSummary {
  entities: RevisionEntityChange[];
  counts: Record<RevisionAction, number>;
  more: boolean;
}

export interface ProjectRevision {
  revision: string | null;
  parent_revision: string | null;
  source: RevisionSource;
  client: string | null;
  request_id: string | null;
  summary: RevisionSummary;
  created_at: string;
}
