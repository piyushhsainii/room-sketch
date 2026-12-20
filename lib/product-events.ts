import { z } from "zod";

export const productEvent = z.object({
  event: z.enum([
    "landing_viewed", "community_project_viewed", "editor_opened", "template_opened",
    "room_drawn", "furniture_placed", "preview_opened", "walkthrough_started",
    "project_created", "project_saved", "share_link_copied", "project_published",
  ]),
  session: z.uuidv4(),
  attribution: z.object({
    utm_source: z.enum(["instagram", "youtube", "x", "linkedin", "pinterest", "reddit"]),
    utm_medium: z.enum(["organic_social", "paid_social", "referral"]).optional(),
    utm_campaign: z.enum(["30_days_of_roomsketch", "series_04", "series_05"]).optional(),
    utm_content: z.enum([
      "gaming_bedroom", "studio", "office", "villa", "cabin", "developer_bedroom",
      "cafe", "remote_house", "garden_house", "library",
    ]).optional(),
  }).strict().optional(),
}).strict();

export type ProductEvent = z.infer<typeof productEvent>;
