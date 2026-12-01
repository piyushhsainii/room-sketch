import { getSupabaseServerClient } from "@/lib/supabase/server";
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
      id, name, thumbnail_url, star_count,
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
  const projects = rows.slice(0, PAGE_SIZE).map((project) => {
    const author = Array.isArray(project.users) ? project.users[0] : project.users;
    return {
      id: project.id,
      name: project.name,
      thumbnail_url: project.thumbnail_url,
      star_count: project.star_count,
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
