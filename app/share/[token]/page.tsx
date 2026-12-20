// app/share/[token]/page.tsx
import { getShareProject } from "@/components/workspace/lib/getShareProject";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ShareView from "./shareView";
import { projectShareMetadata } from '@/lib/workspace/project-share-metadata';

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  return projectShareMetadata(await getShareProject(token), { token });
}

export default async function SharePage({ params }: Props) {
  const { token } = await params;
  const project = await getShareProject(token);

  if (!project) notFound();

  return <ShareView key={project.id} token={token} initialData={project} />;
}
