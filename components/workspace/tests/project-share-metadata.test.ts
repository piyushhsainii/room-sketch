import { projectShareMetadata } from '@/lib/workspace/project-share-metadata';
import { projectPreviewUrl } from '@/lib/workspace/project-preview';

const project = { id: 'project', project_name: 'Courtyard House', updated_at: 'yesterday',
  floorplan_editor_state: { revision: 'current-revision' }, builder: { full_name: 'Designer' } };

test('share metadata uses the same revision as cards and an anonymous-accessible token image', () => {
  const metadata = projectShareMetadata(project, { token: 'private-share' });
  const graph = metadata.openGraph as { images: { url: string; width: number; height: number }[]; url: string };
  const image = new URL(graph.images[0].url);
  expect(image.pathname + image.search).toBe(projectPreviewUrl(project, { token: 'private-share' }));
  expect(graph.images[0]).toMatchObject({ width: 1200, height: 630 });
  expect(graph.url).toContain('/share/private-share');
  expect(metadata.alternates?.canonical).toBe(graph.url);
  expect(metadata.twitter).toMatchObject({ card: 'summary_large_image', images: [image.href] });
});

test('published project links have public social previews without a private share token', () => {
  const metadata = projectShareMetadata(project, { public: true });
  const graph = metadata.openGraph as { images: { url: string }[]; url: string };
  const image = new URL(graph.images[0].url);
  expect(image.searchParams.get('public')).toBe('1');
  expect(image.searchParams.has('token')).toBe(false);
  expect(graph.url).toContain('/community/project');
  expect(metadata.alternates?.canonical).toBe(graph.url);
});

test('preview links respect the configured public origin', () => {
  const previous = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.NEXT_PUBLIC_SITE_URL = 'https://plans.example.test';
  try {
    const metadata = projectShareMetadata(project, { token: 'shared' });
    expect(metadata.openGraph).toMatchObject({ url: 'https://plans.example.test/share/shared',
      images: [expect.objectContaining({ url: expect.stringContaining('https://plans.example.test/api/projects/') })] });
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = previous;
  }
});

test('revoked or missing shares do not expose project-specific image metadata', () => {
  expect(projectShareMetadata(null, { token: 'revoked' }).openGraph).toBeUndefined();
});
