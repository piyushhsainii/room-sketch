jest.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: jest.fn() }));

import { getShareProject } from "@/components/workspace/lib/getShareProject";
import { getViewableProject } from "@/components/workspace/lib/getViewableProject";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const projects = [
  { id: "public", name: "Office Space", published: true, share_enabled: false, share_token: null },
  { id: "shared", name: "Client draft", published: false, share_enabled: true, share_token: "active" },
  { id: "private", name: "Private draft", published: false, share_enabled: false, share_token: "disabled" },
];

beforeEach(() => {
  const filters: Record<string, unknown> = {};
  const query = {
    select: jest.fn().mockReturnThis(),
    eq: (column: string, value: unknown) => {
      filters[column] = value;
      return query;
    },
    maybeSingle: async () => ({
      data: projects.find(project =>
        Object.entries(filters).every(([key, value]) => project[key as keyof typeof project] === value),
      ) ?? null,
      error: null,
    }),
  };
  jest.mocked(getSupabaseServerClient).mockReturnValue({ from: () => query } as never);
});

test("a published project opens with no share token", async () => {
  await expect(getViewableProject({ id: "public" })).resolves.toMatchObject({ project_name: "Office Space" });
});

test("a link-shared draft cannot be opened by ID through Community", async () => {
  await expect(getViewableProject({ id: "shared" })).resolves.toBeNull();
});

test("a token URL still opens a project with link sharing enabled", async () => {
  await expect(getShareProject("active")).resolves.toMatchObject({ project_name: "Client draft" });
});

test("a disabled token URL remains inaccessible", async () => {
  await expect(getShareProject("disabled")).resolves.toBeNull();
});
