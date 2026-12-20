# RoomSketch product analytics

## Enable on staging

1. Create a separate staging project in PostHog Cloud. Use its project token from project settings, never a personal API key. Select the matching region.
2. Set `POSTHOG_PROJECT_TOKEN=phc_…` and `POSTHOG_REGION=eu` or `us` in the server environment at **build time and runtime**. Restart development or rebuild when configuration changes. Leaving either value blank disables the prompt and capture route. Clearing the runtime token stops forwarding immediately.
3. Keep replay and automatic capture off. Review project access, IP retention settings, retention period and consent wording before using production data. Add a hosting rate limit for POST /api/product-events before promoting broadly. The relay validates event shape and browser origin context but cannot authenticate traffic from scripts.
4. Visit the homepage in a clean browser profile. Try `/?utm_source=instagram&utm_medium=organic_social&utm_campaign=30_days_of_roomsketch&utm_content=gaming_bedroom`. Confirm no product-event requests before a choice or after declining. Reopen **Product analytics settings** at the bottom of the homepage and allow. Expect a landing event with only the approved labels.
5. Open a draft, draw a room, place furniture, switch to full 3D, enter walk mode, then sign in and save. Check POST responses for 204 and confirm the events in PostHog. A successful HTTP response alone does not guarantee ingestion. Decline again and confirm further actions stop sending requests.

## What gets measured

The [PostHog Capture API](https://posthog.com/docs/api/capture) receives a random per-tab visit ID, event name and optional allowlisted campaign tags. Person processing and GeoIP enrichment are disabled. The relay creates a fresh request without browser IP headers, cookies, URLs, account details, project identifiers or design contents. No PostHog browser SDK is installed. Existing Vercel Analytics is independent of this setting.

The homepage and public community design pages ask for opt-in and remember the choice in local storage. Revisit the homepage to change the setting. Direct visitors on other routes remain untracked without a prior opt-in. Session storage holds the first approved attribution, visit ID and observed event names. The visit resets after 30 minutes without a measured action. Unknown values are discarded, and a recognized source is required. Extend the vocabulary in `lib/product-events.ts` before adding campaign tags. Withdrawal clears the current tab's visit and stops future collection across tabs. It does not delete past events.

Each event fires at most once per visit. Failed requests are dropped. Counts represent opted-in visits, **not unique people, subscriptions or retention**.

| Event | Meaning |
| --- | --- |
| landing_viewed | Homepage viewed with consent |
| community_project_viewed | Community project route visited, regardless of render success |
| template_opened | Draft opened with a recognized template |
| editor_opened | Editable workspace mounted |
| room_drawn, furniture_placed | Direct drawing and placement tools used, excluding imports and AI |
| preview_opened | Full 3D tab selected, excluding default split view |
| walkthrough_started | Editor entered walk mode |
| project_created | New draft saved to an account, including sign-in resume |
| project_saved | New draft saved or existing editor save resolved |
| share_link_copied, project_published | Successful clipboard copy or publish action in the share dialog |

Create an ordered conversion funnel from landing_viewed to editor_opened to project_created. Use a one-hour window and break down by utm_source. Separately compare editor_opened to walkthrough_started and project_saved to share_link_copied. Split-view users can save without entering full 3D. Events are sent asynchronously so avoid imposing strict ordering on actions that share a click.

Run `npm.cmd test -- product-analytics` for the mocked consent, schema and relay tests.
