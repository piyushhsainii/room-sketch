import { NextRequest } from "next/server";
import sharp from "sharp";
import { createServerSupabaseClient, getSupabaseServerClient } from "@/lib/supabase/server";
import { migrateToMultiFloor } from "@/components/workspace/lib/migrateToMultiFloor";
import { sceneJSONToFloorPlanState } from "@/lib/workspace/floorPlanConvertor";
import { parseDocument } from "@/mcp/document-schema";
import { renderSchematic } from "@/mcp/preview-geometry";
import { hasFloorContent } from "@/lib/workspace/project-preview";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  const token = request.nextUrl.searchParams.get("token");
  const db = getSupabaseServerClient();
  // Service-role reads must be constrained before fetching private geometry.
  let query = db.from("projects").select("floorplan_editor_state,scene_json");
  query = query.eq("id", id);
  if (token) {
    query = query.eq("share_token", token).eq("share_enabled", true);
  } else if (request.nextUrl.searchParams.get("public") === "1") {
    query = query.eq("published", true);
  } else {
    const client = await createServerSupabaseClient();
    const { data: { user } } = await client.auth.getUser();
    if (!user) return new Response(null, { status: 404 });
    query = query.eq("user_id", user.id);
  }
  const { data, error } = await query.maybeSingle();
  if (error) return new Response(null, { status: 503 });
  if (!data) return new Response(null, { status: 404 });
  try {
    const saved = data.floorplan_editor_state;
    const legacy = !saved?.projectFloorPlan && !saved?.floorPlanState && data.scene_json
      ? sceneJSONToFloorPlanState(data.scene_json) : null;
    const layout = saved?.projectFloorPlan ?? saved?.floorPlanState ?? legacy?.projectFloorPlan;
    if (!layout) return new Response(null, { status: 404 });
    const document = parseDocument({
      revision: saved?.revision ?? null,
      projectFloorPlan: migrateToMultiFloor(layout),
      sceneConfig: saved?.sceneConfig ?? legacy?.sceneConfig,
    });
    // Prefer the lowest inhabited floor so a selected empty floor cannot hide the building.
    const floors = [...document.projectFloorPlan.floors].sort((a, b) => a.order - b.order);
    const floor = floors.find(f => hasFloorContent(f.state));
    if (!floor) return new Response(null, { status: 404 });
    const { svg } = renderSchematic(document, floor, "cutaway");
    const png = await sharp(Buffer.from(svg), { limitInputPixels: 1024 ** 2 })
      .flatten({ background: "#f7f6f2" })
      .resize(1200, 630, { fit: "contain", background: "#f7f6f2" }).png().toBuffer();
    return new Response(new Uint8Array(png), {
      headers: { "Content-Type": "image/png", "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    console.error("[project snapshot] rendering failed", error);
    return new Response(null, { status: 500 });
  }
}
