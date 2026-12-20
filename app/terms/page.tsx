import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "../_legal/LegalPage";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "RoomSketch terms for using the editor, sharing designs, connecting assistants and managing subscriptions.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      summary="These terms cover your use of the RoomSketch editor, project viewer, community and connected tools."
      sections={[
        ["Using RoomSketch", <>By using RoomSketch, you agree to these terms. If you use it for an organisation, you must have authority to act for it. Keep your sign-in details and access tokens secure. Tell us if you suspect unauthorised access. Our <Link href="/privacy">Privacy Policy</Link> explains how we handle information.</>],
        ["Planning and accuracy", "Use plans, dimensions, quantities, renders and AI suggestions for visual planning. Check actual measurements before buying furniture or materials. Have qualified professionals verify structural, safety, accessibility, permit and building requirements before construction. RoomSketch does not certify designs."],
        ["Your work and permissions", "You retain your rights in your original work. You give RoomSketch permission to store, process, render and display your content as needed to provide the features you use, including sharing you choose. Only upload material you have permission to use. Rights in third-party models, textures and other assets remain with their owners."],
        ["Sharing responsibly", "Check for sensitive details before publishing or sharing a link. Get permission before sharing someone else’s private floor plan. Public viewing does not by itself give others permission to redistribute a design. Do not harass others, infringe rights, bypass access controls or interfere with the service."],
        ["Assistants and integrations", "Review the permissions you grant to external tools. Depending on those permissions they can read or change project data. Check proposed edits and saved results. Third-party services have their own terms."],
        ["Plans and cancellation", "Where paid plans are offered, review the price, billing interval, renewal terms and included features at checkout. For a recurring plan, cancel before renewal to stop the next charge. After a confirmed scheduled cancellation, paid access continues through the current billing period. Contact us with billing or refund questions."],
        ["Service changes and access", "Features and availability can change. Keep independent copies of important work. We may restrict access to address misuse or protect users and the service. We’ll update this page when these terms change. Nothing here limits rights that applicable law does not allow you to waive."],
      ]}
    />
  );
}
