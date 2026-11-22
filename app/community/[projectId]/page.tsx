import { notFound } from "next/navigation";
import ShareView from "@/app/share/[token]/shareView";
import { getViewableProject } from "@/components/workspace/lib/getViewableProject";

export const dynamic = "force-dynamic";

export default async function PublishedProjectPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const project = await getViewableProject({ id: projectId });
  if (!project) notFound();

  return <ShareView initialData={project} />;
}
