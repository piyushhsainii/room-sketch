import { POST } from "@/app/api/product-events/route";
import { capture, chooseAnalytics, configureAnalytics } from "@/lib/product-analytics";

const send = jest.fn().mockResolvedValue({ ok: true });
const original = globalThis.fetch;
const env = process.env;
const session = "396bb71d-ae35-4583-ac9b-f02c7cfde94a";
const valid = { event: "room_drawn", session };
function request(data: unknown, site = "same-origin") {
  return new Request("https://example.org/api/product-events", {
    method: "POST", headers: { "sec-fetch-site": site, "content-type": "application/json" },
    body: JSON.stringify(data),
  });
}
beforeEach(() => {
  process.env = { ...env, POSTHOG_REGION: "eu", POSTHOG_PROJECT_TOKEN: "phc_test" };
  globalThis.fetch = send.mockClear();
});
afterEach(() => {
  globalThis.fetch = original;
  process.env = env;
});

test("requires configuration, explicit consent, and only sends approved first-touch tags once", () => {
  const storage = new Map<string, string>();
  const store = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  };
  const mocks = {
    localStorage: store, sessionStorage: store,
    window: { dispatchEvent: jest.fn(), location: { search: "?utm_source=instagram&utm_content=library&utm_campaign=series_04&utm_medium=private&token=secret" } },
  };
  const originals = Object.getOwnPropertyDescriptors(globalThis);
  try {
    for (const [key, value] of Object.entries(mocks)) {
      Object.defineProperty(globalThis, key, { value, configurable: true });
    }
    configureAnalytics(true);
    capture("landing_viewed");
    chooseAnalytics(false);
    capture("landing_viewed");
    configureAnalytics(false);
    chooseAnalytics(true);
    capture("landing_viewed");
    expect(send).not.toHaveBeenCalled();
    configureAnalytics(true);
    capture("landing_viewed");
    capture("landing_viewed");
    capture("editor_opened");
    expect(send).toHaveBeenCalledTimes(2);
    const first = JSON.parse(send.mock.calls[0][1].body);
    expect(first).toEqual({ event: "landing_viewed", session: expect.any(String), attribution: {
      utm_source: "instagram", utm_content: "library", utm_campaign: "series_04",
    } });
    expect(JSON.parse(send.mock.calls[1][1].body).session).toBe(first.session);
    chooseAnalytics(false);
    capture("project_created");
    expect(send).toHaveBeenCalledTimes(2);
    expect(storage.size).toBe(1);
  } finally {
    configureAnalytics(false);
    for (const key of Object.keys(mocks)) {
      const saved = Object.getOwnPropertyDescriptor(originals, key)?.value;
      if (saved) Object.defineProperty(globalThis, key, saved);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test("rejects unconfigured, cross-site and unapproved data", async () => {
  expect((await POST(request(valid, "cross-site"))).status).toBe(403);
  for (const data of [{ project: "secret" }, { event: "other" }, { session: "user" }, { attribution: { utm_source: "private" } }]) {
    expect((await POST(request({ ...valid, ...data }))).status).toBe(400);
  }
  delete process.env.POSTHOG_PROJECT_TOKEN;
  expect((await POST(request(valid))).status).toBe(404);
  expect(send).not.toHaveBeenCalled();
});

test("sends only the anonymous capture payload to the configured region", async () => {
  expect((await POST(request(valid))).status).toBe(204);
  expect(send.mock.calls[0][0]).toBe("https://eu.i.posthog.com/i/v0/e/");
  expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({
    event: valid.event, distinct_id: session, api_key: "phc_test",
    properties: { $process_person_profile: false, $geoip_disable: true },
  });
});
