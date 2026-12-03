import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Lightbulb, Mail, MessageSquare } from "lucide-react";
import Nav from "@/components/landing/Nav";
import Footer from "@/components/landing/Footer";
import "../landing.css";

export const metadata: Metadata = {
  title: "Contact",
  description: "Get in touch with RoomSketch for product support, feedback, or team enquiries.",
  alternates: { canonical: "/contact" },
};

const topics = [
  { title: "A little help?", label: "Product support", icon: MessageSquare, description: "Stuck on a floor plan, export, or account setting? Tell us what happened and we’ll take a look.", subject: "RoomSketch support" },
  { title: "An idea to share?", label: "Feedback & ideas", icon: Lightbulb, description: "Tell us what would make your design process better. We’d love to hear what you’re working on.", subject: "RoomSketch feedback" },
  { title: "Something bigger?", label: "Teams & partnerships", icon: Mail, description: "Have a team workflow or a collaboration in mind? Let’s talk about how RoomSketch could fit.", subject: "RoomSketch team enquiry" },
];

export default function ContactPage() {
  return (
    <main className="landing">
      <div className="landing-content">
        <Nav />
        <section className="contact-section landing-grid" aria-labelledby="contact-title">
          <div className="contact-heading">
            <span className="section-kicker">Get in touch</span>
            <h1 id="contact-title">Good spaces start<br />with a conversation.</h1>
            <p>A question, a rough edge, or your next big idea.<br className="hidden sm:block" /> We’re here to hear it.</p>
            <a className="contact-email" href="mailto:hello@roomsketch.com">hello@roomsketch.com <ArrowUpRight size={22} aria-hidden="true" /></a>
          </div>
          <div className="contact-grid">
            {topics.map(({ title, label, icon: Icon, description, subject }) => (
              <article className="contact-card landing-card" key={label}>
                <Icon size={24} strokeWidth={1.5} aria-hidden="true" />
                <span className="section-kicker">{label}</span>
                <h2>{title}</h2>
                <p>{description}</p>
                <a href={`mailto:hello@roomsketch.com?subject=${encodeURIComponent(subject)}`}>Write to us <ArrowUpRight size={16} aria-hidden="true" /></a>
              </article>
            ))}
          </div>
          <div className="contact-help">
            <p>For a support question, include your project link, browser, and a screenshot if you can. Please leave out passwords and payment details.</p>
            <div><Link href="/#faq">Browse common questions <ArrowUpRight size={15} aria-hidden="true" /></Link><Link href="/docs/mcp">MCP connection guide <ArrowUpRight size={15} aria-hidden="true" /></Link></div>
          </div>
        </section>
        <Footer />
      </div>
    </main>
  );
}
