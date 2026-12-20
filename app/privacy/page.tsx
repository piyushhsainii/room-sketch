import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "../_legal/LegalPage";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How RoomSketch handles drafts, saved projects, sharing, connected assistants and account data.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      summary="A floor plan can reveal where you live and how you use your space. Here’s what RoomSketch stores and what others can see."
      sections={[
        ["Drafts on your device", "The guest editor uses browser storage to restore unfinished work. Anyone using the same browser profile may be able to open it. Clearing site data can erase unsaved drafts. Save work you want to keep before clearing it."],
        ["Accounts and saved designs", "We use account details such as your name, email and user ID to sign you in and associate you with your work. Session cookies keep you signed in. Supabase supports authentication and storage for project data such as layouts, dimensions, furnishings, previews, revisions and review comments."],
        ["Sharing and community projects", "Anyone with an enabled share link may view the project and forward the link. Publishing to the community makes the design publicly discoverable. Project titles, your display name and preview images may appear in link previews. Remove addresses and sensitive details first. Disabling a link or unpublishing cannot recall copies or cached previews."],
        ["Connected assistants", "If you connect an AI assistant, its provider may receive project details and tool results within the access you grant. The assistant may also save changes if you permit editing. Review the provider’s privacy terms and revoke access when you no longer need it. Revocation does not erase information already received by the provider."],
        ["Email and billing", "We use the email address and messages you provide to answer support requests and send relevant account or waitlist updates. Resend helps deliver email. When paid plans are available, Dodo Payments processes checkout. We use billing details such as your email, customer and subscription IDs, plan and payment status to manage access."],
        ["Site usage", "Vercel Web Analytics helps us understand visits, including pages viewed, referral sources and device information."],
        ["Optional product analytics", <>Where enabled, PostHog receives events such as opening the editor or saving a design only after you opt in. Events include a random session ID and may include campaign labels. They exclude design contents and session recordings. Your browser stores your choice. To withdraw permission for future events, open Product analytics settings at the bottom of the <Link href="/">homepage</Link> and choose Decline.</>],
        ["Storage and removal", "Archiving keeps your project available for restoration. It does not erase it. To request removal of saved data or an account, contact us from your account email. We may need to verify your identity. Some records may need to be kept for billing, security or legal obligations."],
        ["Your choices", <>You can <Link href="/contact">contact RoomSketch</Link> to request access, correction, a copy or deletion of your information, withdraw consent or object to processing. Applicable rights depend on where you live. You may also contact your local data protection authority. See our <Link href="/terms">Terms of Service</Link> for rules on sharing designs.</>],
      ]}
    />
  );
}
