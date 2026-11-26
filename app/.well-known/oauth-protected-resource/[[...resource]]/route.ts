import { discoveryResponse, resourceMetadata } from '@/mcp/oauth-metadata';

export async function GET(request: Request, context: { params: Promise<{ resource?: string[] }> }) {
  const { resource } = await context.params;
  const metadata = resourceMetadata();
  if (resource && '/' + resource.join('/') !== new URL(metadata.resource).pathname) {
    return new Response(null, { status: 404 });
  }
  return discoveryResponse(request, metadata);
}
