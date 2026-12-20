import { getSupabaseServerClient } from "@/lib/supabase/server";

export type ShareProject = {
  id: string;
  project_name: string;
  scene_json: unknown;
  // NEW — the real multi-floor save. { projectFloorPlan, sceneConfig } per
  // context.md §8. This is what the editor actually writes on every save;
  // scene_json is a derived single-floor snapshot and lags behind it.
  floorplan_editor_state: unknown;
  thumbnail_url: string | null;
  render_url: string | null;
  updated_at?: string;
  builder: { full_name: string | null; avatar_url: string | null } | null;
};

export async function getViewableProject(
  access: { token: string } | { id: string },
): Promise<ShareProject | null> {
  const supabase = getSupabaseServerClient();

  const query = supabase
    .from("projects")
    .select(
      "id, name, scene_json, floorplan_editor_state, thumbnail_url, render_url, updated_at, user:user_id(full_name, avatar_url)",
    );

  // This client bypasses RLS, so each access path must enforce its own visibility.
  const { data: project, error } = await ("token" in access
    ? query.eq("share_token", access.token).eq("share_enabled", true)
    : query.eq("id", access.id).eq("published", true)
  ).maybeSingle();

  if (error) throw new Error('Could not load the shared project.', { cause: error });
  if (!project) return null;

  const builder = Array.isArray(project.user)
    ? (project.user[0] ?? null)
    : (project.user ?? null);

  return {
    id: project.id,
    project_name: project.name,
    scene_json: project.scene_json,
    floorplan_editor_state: project.floorplan_editor_state,
    thumbnail_url: project.thumbnail_url,
    render_url: project.render_url,
    updated_at: project.updated_at,
    builder: builder
      ? { full_name: builder.full_name, avatar_url: builder.avatar_url }
      : null,
  };
}
