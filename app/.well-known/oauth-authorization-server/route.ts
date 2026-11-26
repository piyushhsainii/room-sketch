import { authorizationMetadata, discoveryResponse } from '@/mcp/oauth-metadata';

export function GET(request: Request) {
  return discoveryResponse(request, authorizationMetadata());
}
