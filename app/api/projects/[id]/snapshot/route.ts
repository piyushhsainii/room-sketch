import { NextRequest } from "next/server";
import sharp from "sharp";
import { createServerSupabaseClient, getSupabaseServerClient } from "@/lib/supabase/server";
import { migrateToMultiFloor } from "@/components/workspace/lib/migrateToMultiFloor";
import { sceneJSONToFloorPlanState } from "@/lib/workspace/floorPlanConvertor";
import { parseDocument } from "@/mcp/document-schema";
import { renderPreview } from "@/mcp/preview";
import { hasFloorContent } from "@/lib/workspace/project-preview";
import { DEFAULT_SCENE_CONFIG } from '@/components/workspace/lib/constants';

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  const token = request.nextUrl.searchParams.get("token");
  const db = getSupabaseServerClient();
  // Service-role reads must be constrained before fetching private geometry.
  let query = db.from("projects").select("floorplan_editor_state,scene_json,floorplan_url,render_url,thumbnail_url");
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
    const originalPreview = () => {
      const original = data.floorplan_url || data.render_url || data.thumbnail_url;
      if (!original) return new Response(null, { status: 404 });
      const image = new URL(original, request.url);
      if (!['http:', 'https:'].includes(image.protocol) || (image.pathname === request.nextUrl.pathname && image.origin === request.nextUrl.origin))
        return new Response(null, { status: 404 });
      return new Response(null, { status: 307, headers: { Location: image.href,
        'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } });
    };
    const saved = data.floorplan_editor_state;
    const legacy = !saved?.projectFloorPlan && !saved?.floorPlanState && data.scene_json
      ? sceneJSONToFloorPlanState(data.scene_json) : null;
    const layout = saved?.projectFloorPlan ?? saved?.floorPlanState ?? legacy?.projectFloorPlan;
    if (!layout) {
      // Upload-only projects have no saved geometry yet. Keep their original
      // floorplan visible through the same authorized image endpoint.
      return originalPreview();
    }
    const document = parseDocument({
      revision: saved?.revision ?? null,
      projectFloorPlan: migrateToMultiFloor(layout),
      sceneConfig: { ...DEFAULT_SCENE_CONFIG, ...legacy?.sceneConfig, ...saved?.sceneConfig },
    });
    // Prefer the lowest inhabited floor so a selected empty floor cannot hide the building.
    const floors = [...document.projectFloorPlan.floors].sort((a, b) => a.order - b.order);
    const floor = floors.find(f => hasFloorContent(f.state));
    if (!floor) return originalPreview();
    const svg = renderPreview(document, floor.id, true, { width: 1200, height: 630 });
    const png = await sharp(Buffer.from(svg), { limitInputPixels: 1024 ** 2 })
      .flatten({ background: "#ffffff" })
      .resize(1200, 630, { fit: "contain", background: "#ffffff" }).png().toBuffer();
    return new Response(new Uint8Array(png), {
      headers: { "Content-Type": "image/png", "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    console.error("[project snapshot] rendering failed", error);
    return new Response(null, { status: 500 });
  }
}
