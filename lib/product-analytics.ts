import { productEvent, type ProductEvent } from "./product-events";

const preference = "roomsketch:product-analytics:v1";
const visit = preference + ":visit";
const timeout = 30 * 60 * 1000;
let enabled = false;

export function configureAnalytics(configured: boolean) {
  enabled = configured;
}

export function analyticsChoice() {
  try {
    return localStorage.getItem(preference);
  } catch {
    return "denied";
  }
}

export function chooseAnalytics(allow: boolean) {
  try {
    localStorage.setItem(preference, allow ? "allowed" : "denied");
    sessionStorage.removeItem(visit);
    window.dispatchEvent(new Event("roomsketch-consent"));
    return true;
  } catch {
    return false;
  }
}

export function capture(event: ProductEvent["event"]) {
  if (!enabled || analyticsChoice() !== "allowed") return;
  try {
    const now = Date.now();
    const prior = JSON.parse(sessionStorage.getItem(visit) || "null");
    const session = prior?.expires > now ? prior : { id: crypto.randomUUID(), seen: [] };
    if (!prior || prior.expires <= now) {
      const query = new URLSearchParams(window.location.search);
      // Use the same finite vocabulary on both sides of the network boundary.
      session.attribution = filterAttribution(query);
    }
    session.expires = now + timeout;
    const seen = session.seen.includes(event);
    if (!seen) session.seen.push(event);
    sessionStorage.setItem(visit, JSON.stringify(session));
    if (seen) return;
    const payload = productEvent.parse({ event, session: session.id, attribution: session.attribution });
    void fetch("/api/product-events", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload), credentials: "omit", referrerPolicy: "no-referrer",
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Storage restrictions and failed requests must never interrupt design work.
  }
}

function filterAttribution(query: URLSearchParams) {
  const schema = productEvent.shape.attribution.unwrap();
  const values = Object.fromEntries(Object.entries(schema.shape).map(([label, field]) => [
    label, field.safeParse(query.get(label)).data,
  ]));
  return schema.safeParse(values).data;
}
