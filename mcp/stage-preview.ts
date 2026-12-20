import { completeBatchDesign, type designBriefSchema } from './design-completion';
import { applyOperations, type DesignDocument } from './document';
import type { Operation } from './schemas';
import type { z } from 'zod';
import { withEntityIds } from './entity-ids';
import { payloadHash } from './payload-hash';
import { autoRepairWorkspace } from './workspace-review';

export function stageDesignPreview(project: { name: string; document: DesignDocument }, operations: Operation[], fullMaterials: boolean,
  options: { designBrief?: z.infer<typeof designBriefSchema>; requestText?: string; autoRepair?: boolean } = {}) {
  return withEntityIds(payloadHash({ project, operations, fullMaterials, options }), () => {
    const preview = applyOperations(project.document, operations, fullMaterials);
    const repairOnly = !options.designBrief && !options.requestText && operations.length > 0 &&
      operations.every(operation => operation.op === 'repair_outdoor_surface' ||
        (operation.op === 'update_opening' && Object.keys(operation).every(key =>
          ['op', 'floor_id', 'id', 'expected_hash', 'is_open', 'open_amount'].includes(key))));
    const completion = repairOnly ? undefined : completeBatchDesign(preview.document, operations, fullMaterials,
      { name: project.name, requestText: options.requestText, brief: options.designBrief, previous: project.document });
    return { preview, completion, repairs: options.autoRepair ? autoRepairWorkspace(preview.document) : [] };
  });
}
