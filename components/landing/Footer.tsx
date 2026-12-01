"use client";

import { RoomSketchLogo } from "@/components/ui/RoomSketchLogo";
import Link from "next/link";
import { useState } from "react";

const CLAY = {
  canvas: "var(--landing-canvas)",
  surface: "var(--landing-paper)",
  textPrimary: "#1A1A1A",
  textMuted: "var(--landing-muted)",
  lightShadow: "rgba(255,255,255,0.75)",
  darkShadow: "rgba(0,0,0,0.08)",
  accentText: "var(--landing-muted)",
};

const FOOTER_LINKS = [
  { label: "Product", href: "#features" },
  { label: "Pricing", href: "#pricing" },
  { label: "MCP docs", href: "/docs/mcp" },
  { label: "Privacy", href: "#" },
  { label: "Terms", href: "#" },
  { label: "Contact", href: "mailto:hello@roomsketch.com" },
];

export default function Footer() {
  return (
    <footer
      style={{
        background: CLAY.canvas,
        borderTop: "none",
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.6), 0 -1px 0 rgba(0,0,0,0.05)`,
        padding: "28px 24px",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 16,
        justifyContent: "space-between",
        fontSize: 12.5,
        fontWeight: 300,
        color: CLAY.textMuted,
      }}
    >
      <Link href="/" className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4">
        <RoomSketchLogo width={112} />
      </Link>

      <div style={{ display: "flex", gap: 28, flexWrap: "wrap" }}>
        {FOOTER_LINKS.map(link => (
          <FooterLink key={link.label} href={link.href}>{link.label}</FooterLink>
        ))}
      </div>

      <span style={{ fontSize: 10.5, color: CLAY.accentText, letterSpacing: "0.04em" }}>
        Floor plan → live 3D
      </span>
    </footer>
  );
}

function FooterLink({ href, children }: { href: string; children: React.ReactNode }) {
  const [hovered, setHovered] = useState(false);
  return (
    <a
      href={href}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        color: hovered ? CLAY.textPrimary : CLAY.textMuted,
        textDecoration: "none",
        transition: "color 160ms ease",
      }}
    >
      {children}
    </a>
  );
}
