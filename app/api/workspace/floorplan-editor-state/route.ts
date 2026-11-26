import { NextResponse } from "next/server";
import { projectFloorPlanToSceneJSON } from "@/lib/workspace/floorPlanConvertor";
import { sceneConfigToWorkspaceConfig } from "@/lib/workspace/sceneConfigToWorkspaceConfig";
import type { SceneConfig } from "@/components/workspace/lib/scene-config"
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ProjectFloorPlan } from "@/components/workspace/lib/floor-data";
import { migrateToMultiFloor } from "@/components/workspace/lib/migrateToMultiFloor";
import { z } from "zod";
import { historyEnabled } from "@/mcp/revisions";
import { ProjectService } from "@/mcp/service";
import {
  DEFAULT_FP,
  FloorPlanState,
} from "@/components/workspace/lib/constants";

export const runtime = "nodejs";

type FloorplanEditorState = {
  projectFloorPlan?: ProjectFloorPlan;
  floorPlanState?: FloorPlanState;
  sceneConfig: SceneConfig;
};

export async function GET(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get("project_id");
    if (!projectId)
      return NextResponse.json(
        { error: "Missing project_id" },
        { status: 400 },
      );

    const { data, error } = await supabase
      .from("projects")
      .select("floorplan_editor_state")
      .eq("id", projectId)
      .eq("user_id", user.id)
      .single();

    if (error || !data)
      return NextResponse.json({ error: "Not found" }, { status: 404 });

    return NextResponse.json({
      floorplan_editor_state: data.floorplan_editor_state ?? null,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to load floorplan editor state" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = (await request.json()) as {
      project_id: string;
      state: FloorplanEditorState;
      base_revision?: string | null;
      restore_revision?: string | null;
      thumbnail_url?: string;
    };

    if (body.restore_revision !== undefined) {
      if (!historyEnabled()) return NextResponse.json({ error: "Version history is disabled." }, { status: 404 });
      if (!z.string().uuid().safeParse(body.project_id).success ||
        !z.string().uuid().nullable().safeParse(body.restore_revision).success ||
        !z.string().uuid().nullable().safeParse(body.base_revision).success) {
        return NextResponse.json({ error: "Invalid restore revision." }, { status: 400 });
      }
      const service = new ProjectService({ userId: user.id, tokenId: "", projectIds: [body.project_id], scopes: ["projects:read"] });
      const row = await service.revision(body.project_id, body.restore_revision, true);
      if (!row?.snapshot) return NextResponse.json({ error: "Revision unavailable." }, { status: 404 });
      body.state = row.snapshot;
    }
    if (
      !body.project_id ||
      !body.state?.sceneConfig ||
      (!body.state.projectFloorPlan && !body.state.floorPlanState)
    ) {
      return NextResponse.json({ error: "Missing fields" }, { status: 400 });
    }

    // Ownership check now happens via RLS on the update below (using the
    // user-session client), but we still verify existence explicitly for
    // a clean 404 vs. a silent no-op update.
    const { data: project } = await supabase
      .from("projects")
      .select("id")
      .eq("id", body.project_id)
      .eq("user_id", user.id)
      .single();

    if (!project)
      return NextResponse.json({ error: "Not found" }, { status: 404 });

    const projectFloorPlan: ProjectFloorPlan =
      body.state.projectFloorPlan ??
      migrateToMultiFloor(body.state.floorPlanState ?? DEFAULT_FP);

    const baseRevision = body.base_revision ?? null;
    if (baseRevision !== null && typeof baseRevision !== "string") {
      return NextResponse.json({ error: "Invalid save revision" }, { status: 400 });
    }
    const revision = crypto.randomUUID();
    const sceneJSON = projectFloorPlanToSceneJSON(projectFloorPlan, body.state.sceneConfig);
    const workspaceConfig = sceneConfigToWorkspaceConfig(
      body.state.sceneConfig,
    );

    const updatePayload: Record<string, unknown> = {
      floorplan_editor_state: {
        revision,
        projectFloorPlan,
        sceneConfig: body.state.sceneConfig,
      },
      scene_json: sceneJSON,
      workspace_config: workspaceConfig,
      workspace_enabled: true,
      updated_at: new Date().toISOString(),
    };
    if (body.thumbnail_url) {
      updatePayload.thumbnail_url = body.thumbnail_url;
    }

    const update = supabase
      .from("projects")
      .update(updatePayload)
      .eq("id", body.project_id)
      .eq("user_id", user.id);
    const guardedUpdate = baseRevision === null
      ? update.is("floorplan_editor_state->>revision", null)
      : update.eq("floorplan_editor_state->>revision", baseRevision);
    const { data: saved, error } = await guardedUpdate.select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!saved) {
      return NextResponse.json(
        { error: "This project changed in another session. Your edits are still open in this tab." },
        { status: 409 },
      );
    }

    return NextResponse.json({
      ok: true,
      revision,
      scene_json: sceneJSON,
      workspace_config: workspaceConfig,
    });
  } catch (error) {
    console.log(error);
    return NextResponse.json(
      { error: "Failed to save floorplan editor state" },
      { status: 500 },
    );
  }
}
