export function posthogConfig() {
  const key = process.env.POSTHOG_PROJECT_TOKEN;
  const region = process.env.POSTHOG_REGION;
  if (!key || !/^phc_[a-zA-Z0-9_-]+$/.test(key) || (region !== "eu" && region !== "us")) return null;
  return { key, endpoint: `https://${region}.i.posthog.com/i/v0/e/` };
}
