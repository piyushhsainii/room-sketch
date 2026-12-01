import { getViewableProject, type ShareProject } from "./getViewableProject";

export type { ShareProject } from "./getViewableProject";

export async function getShareProject(token: string): Promise<ShareProject | null> {
  return token ? getViewableProject({ token }) : null;
}
