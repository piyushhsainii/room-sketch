import type { ProjectFloorPlan } from "@/components/workspace/lib/floor-data";
import type { SceneConfig } from "@/components/workspace/lib/scene-config";

export type ProjectDraft = { projectFloorPlan: ProjectFloorPlan; sceneConfig: SceneConfig };

export function draftStorageKey(id: string) {
    return "roomsketch:new-project:v1:import:" + id;
}

export function importedDraftId(raw: string | null) {
    return raw && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(raw) ? raw : null;
}

export function parseProjectDraft(raw: string): ProjectDraft {
    if (raw.length > 5_000_000) throw new Error("The draft file is bigger than 5 MB.");
    try {
        const draft = JSON.parse(raw) as ProjectDraft;
        const plan = draft?.projectFloorPlan;
        if (Array.isArray(plan?.floors) && plan.floors.length <= 30 &&
            plan.floors.some(floor => floor?.id === plan.activeFloorId) &&
            plan.floors.every(floor => Array.isArray(floor?.state?.lineNodes) && Array.isArray(floor?.state?.rooms)) &&
            Array.isArray(draft?.sceneConfig?.rooms)) {
            return { projectFloorPlan: plan, sceneConfig: draft.sceneConfig };
        }
    } catch {
        // Keep failure text stable for any malformed draft.
    }
    throw new Error("This isn't a supported RoomSketch draft.");
}
