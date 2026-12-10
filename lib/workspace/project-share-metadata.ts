import type { Metadata } from 'next';
import { projectPreviewUrl } from './project-preview';

type SharedProject = {
  id: string;
  project_name: string;
  updated_at?: string;
  floorplan_editor_state?: unknown;
  builder?: { full_name: string | null } | null;
};

/** Social crawlers use the same revision and image as project cards, with
 * explicit token/public access instead of a browser's authenticated cookies. */
export function projectShareMetadata(project: SharedProject | null, access: { token: string } | { public: true }): Metadata {
  if (!project) return { title: 'Link not found · roomsketch', description: 'This share link is invalid or no longer active.' };
  const origin = new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://roomsketch.vercel.app');
  const image = new URL(projectPreviewUrl(project, access), origin).href;
  const url = new URL('token' in access ? `/share/${encodeURIComponent(access.token)}` : `/community/${encodeURIComponent(project.id)}`, origin).href;
  const title = `${project.project_name} · Floor Plan · roomsketch`;
  const description = project.builder?.full_name
    ? `A floor plan by ${project.builder.full_name}, built with roomsketch. View in interactive 2D/3D.`
    : 'View this floor plan in interactive 2D/3D, built with roomsketch.';
  return {
    title, description,
    alternates: { canonical: url },
    keywords: ['floor plan', 'floor plan design', '3D floor plan', 'interior design tool', project.project_name, 'roomsketch'],
    openGraph: { title, description, url, type: 'website', siteName: 'roomsketch',
      images: [{ url: image, width: 1200, height: 630, alt: `${project.project_name} floorplan preview` }] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}
