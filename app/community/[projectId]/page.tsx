import { notFound } from "next/navigation";
import ShareView from "@/app/share/[token]/shareView";
import { getViewableProject } from "@/components/workspace/lib/getViewableProject";
import { projectShareMetadata } from '@/lib/workspace/project-share-metadata';

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return projectShareMetadata(await getViewableProject({ id: projectId }), { public: true });
}

export default async function PublishedProjectPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const project = await getViewableProject({ id: projectId });
  if (!project) notFound();

  return <ShareView key={project.id} initialData={project} />;
}
