import type { ReactNode } from "react";
import Link from "next/link";
import Nav from "@/components/landing/Nav";
import Footer from "@/components/landing/Footer";
import "../landing.css";

type Props = {
  title: string;
  summary: string;
  sections: [string, ReactNode][];
};

export default function LegalPage({ title, summary, sections }: Props) {
  return (
    <main className="landing">
      <div className="landing-content">
        <Nav />
        <article className="mx-auto max-w-3xl px-6 pt-28 pb-20 sm:pt-36">
          <p className="text-sm text-neutral-600">Updated <time dateTime="2026-12-21">21 December 2026</time></p>
          <h1 className="mt-4 text-5xl font-semibold sm:text-6xl">{title}</h1>
          <p className="mt-6 mb-10 text-xl leading-relaxed">{summary}</p>
          {sections.map(([heading, body]) => (
            <section key={heading} className="border-t border-neutral-300 py-7">
              <h2 className="mb-3 text-2xl font-semibold">{heading}</h2>
              <p className="leading-7 text-neutral-700 [&_a]:underline [&_a]:underline-offset-4">{body}</p>
            </section>
          ))}
          <Link href="/contact" className="inline-block py-3 font-medium underline underline-offset-4">
            Contact RoomSketch
          </Link>
        </article>
        <Footer />
      </div>
    </main>
  );
}
