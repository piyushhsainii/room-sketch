"use client";

import { RoomSketchLogo } from "@/components/ui/RoomSketchLogo";
import Image from "next/image";
import Link from "next/link";
import { ChevronDown, Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { isWaitlistMode } from "@/lib/flags";

const menus = {
  Product: [
    { title: "Asset library", description: "Materials, furniture, and the finer details", href: "/assets" },
    { title: "How it works", description: "From your first sketch to a finished space", href: "/#how-it-works" },
    { title: "Agents", description: "Build and edit with AI over MCP", href: "/#mcp" },
    { title: "Editor", description: "Your floor plan, brought to life in 3D", href: "/projects/new" },
    { title: "Editor demo", description: "Take a look around, right here", href: "/#walk-mode" },
    { title: "Every perspective", description: "Explore four ways to see your space", href: "/#views" },
    { title: "MCP guide", description: "Connect your favourite AI assistant", href: "/docs/mcp" },
  ],
  "Use cases": [
    { title: "Home design", description: "Make room for your next idea", href: "/#use-cases", image: "/landing/home.webp" },
    { title: "Commercial", description: "Plan spaces for the way you work", href: "/#capabilities", image: "/landing/commercial.webp" },
  ],
  Company: [
    { title: "Community", description: "See what others are creating", href: "/community" },
    { title: "Questions & answers", description: "A little more about RoomSketch", href: "/#faq" },
    { title: "Contact", description: "We’d love to hear from you", href: "/contact" },
  ],
};
type MenuName = keyof typeof menus;

export default function Nav() {
  const [active, setActive] = useState<MenuName | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (!navRef.current?.contains(event.target as Node)) {
        if (hoverTimer.current) clearTimeout(hoverTimer.current);
        setActive(null);
        setMobileOpen(false);
      }
    }
    document.addEventListener("pointerdown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
    };
  }, []);

  function cancelHover() {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
  }

  function close() { cancelHover(); setActive(null); setMobileOpen(false); }

  function scheduleHover(name: MenuName | null, pointerType: string) {
    if (pointerType !== "mouse" || !window.matchMedia("(min-width: 768px) and (hover: hover)").matches) return;
    cancelHover();
    hoverTimer.current = setTimeout(() => {
      setActive(name);
      hoverTimer.current = null;
    }, name ? 140 : 220);
  }

  return (
    <nav ref={navRef} className="landing-nav" aria-label="Main navigation"
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close(); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          if (active) navRef.current?.querySelector<HTMLButtonElement>(`[aria-controls="nav-${active.replaceAll(" ", "-")}"]`)?.focus();
          else navRef.current?.querySelector<HTMLButtonElement>(".nav-mobile-toggle")?.focus();
          close();
        }
      }}>
      <Link href="/" className="nav-brand" onClick={close}><RoomSketchLogo width={136} /></Link>
      <button className="nav-mobile-toggle" type="button" aria-label={mobileOpen ? "Close navigation" : "Open navigation"} aria-expanded={mobileOpen} aria-controls="nav-links" onClick={() => { cancelHover(); setMobileOpen(!mobileOpen); setActive(null); }}>
        {mobileOpen ? <X size={21} /> : <Menu size={21} />}
      </button>
      <div id="nav-links" className="nav-links" data-open={mobileOpen}>
        {(Object.keys(menus) as MenuName[]).map((name) => (
          <div className="nav-group" key={name}
            onPointerEnter={(event) => scheduleHover(name, event.pointerType)}
            onPointerLeave={(event) => scheduleHover(null, event.pointerType)}>
            <button className="nav-trigger" type="button" aria-expanded={active === name} aria-controls={`nav-${name.replaceAll(" ", "-")}`} onClick={() => { cancelHover(); setActive(active === name ? null : name); }}>
              {name}<ChevronDown size={13} aria-hidden="true" />
            </button>
            <div id={`nav-${name.replaceAll(" ", "-")}`} className={`nav-dropdown ${name === "Use cases" ? "nav-use-cases" : ""}`} data-open={active === name} aria-hidden={active !== name} inert={active !== name}>
              {menus[name].map((item) => (
                <Link className="nav-dropdown-item" href={item.href} key={item.title} onClick={close}>
                  {"image" in item && <Image src={item.image} alt="" width={358} height={178} sizes="(max-width: 767px) 80vw, 340px" />}
                  <span className="nav-item-copy"><strong>{item.title}</strong><span>{item.description}</span></span>
                </Link>
              ))}
            </div>
          </div>
        ))}
        {!isWaitlistMode && <Link className="nav-pricing" href="/#pricing" onClick={close}>Pricing</Link>}
        <Link className="nav-cta" href={isWaitlistMode ? "/#waitlist" : "/dashboard"} onClick={close}>{isWaitlistMode ? "Join waitlist" : "Get started"}</Link>
      </div>
    </nav>
  );
}
