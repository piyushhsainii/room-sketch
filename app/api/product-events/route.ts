import { productEvent } from "@/lib/product-events";
import { posthogConfig } from "@/lib/posthog-config";

export async function POST(request: Request) {
  const config = posthogConfig();
  if (!config) return new Response(null, { status: 404 });
  if (request.headers.get("sec-fetch-site") !== "same-origin" ||
      request.headers.get("content-type") !== "application/json" ||
      Number(request.headers.get("content-length")) > 512) {
    return new Response(null, { status: 403 });
  }
  const parsed = productEvent.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  const { event, session, attribution } = parsed.data;
  const upstream = await fetch(config.endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: config.key,
      event,
      distinct_id: session,
      properties: { ...attribution, $process_person_profile: false, $geoip_disable: true },
    }),
    redirect: "error",
    signal: AbortSignal.timeout(3000),
  }).catch(() => null);
  return new Response(null, { status: upstream?.ok ? 204 : 502 });
}
