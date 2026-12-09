import { projectMeasurements } from "@/components/dashboard/project-card.data";
import { createServerSupabaseClient, getSupabaseServerClient } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";

const PAGE_SIZE = 20;

export async function GET(req: NextRequest) {
  const supabase = getSupabaseServerClient();
  const { searchParams } = new URL(req.url);
  const cursorStarsRaw = searchParams.get("cursor_stars");
  const cursorIdRaw = searchParams.get("cursor_id");

  const cursorStars =
    cursorStarsRaw !== null && /^-?\d+$/.test(cursorStarsRaw)
      ? cursorStarsRaw
      : null;
  const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const cursorId =
    cursorIdRaw !== null && UUID_RE.test(cursorIdRaw) ? cursorIdRaw : null;

  let query = supabase
    .from("projects")
    .select(
      `
      id, name, thumbnail_url, star_count, updated_at, floorplan_editor_state,
      users:user_id ( full_name, avatar_url )
    `,
    )
    .eq("published", true)
    .order("star_count", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_SIZE + 1);

  if (cursorStars !== null && cursorId !== null) {
    query = query.or(
      `star_count.lt.${cursorStars},and(star_count.eq.${cursorStars},id.lt.${cursorId})`,
    );
  }

  const { data, error } = await query;
  if (error)
    return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = data ?? [];
  const visible = rows.slice(0, PAGE_SIZE);
  const session = await createServerSupabaseClient();
  const { data: { user } } = await session.auth.getUser();
  const starred = new Set<string>();
  if (user && visible.length) {
    const { data: stars, error: starsError } = await session.from("project_stars").select("project_id").eq("user_id", user.id).in("project_id", visible.map(project => project.id));
    if (starsError) return NextResponse.json({ error: "Could not load star status." }, { status: 500 });
    for (const star of stars ?? []) starred.add(star.project_id);
  }
  const projects = visible.map((project) => {
    const measurements = projectMeasurements(project);
    const author = Array.isArray(project.users) ? project.users[0] : project.users;
    return {
      id: project.id,
      name: project.name,
      thumbnail_url: project.thumbnail_url,
      star_count: project.star_count,
      starred: starred.has(project.id),
      updated_at: project.updated_at,
      room_count: measurements.rooms,
      area_m2: measurements.area,
      author_name: author?.full_name || "Anonymous",
      author_avatar_url: author?.avatar_url ?? null,
    };
  });

  const last = projects.at(-1);
  const nextCursor = rows.length > PAGE_SIZE && last
    ? { cursor_stars: last.star_count, cursor_id: last.id }
    : null;

  return NextResponse.json({ projects, nextCursor });
}
