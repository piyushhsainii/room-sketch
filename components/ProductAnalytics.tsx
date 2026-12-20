"use client";

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { analyticsChoice, capture, chooseAnalytics, configureAnalytics } from "@/lib/product-analytics";

function subscribe(update: () => void) {
  window.addEventListener("roomsketch-consent", update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener("roomsketch-consent", update);
    window.removeEventListener("storage", update);
  };
}

export default function ProductAnalytics() {
  const path = usePathname();
  const choice = useSyncExternalStore(subscribe, analyticsChoice, () => "pending");
  const [editing, setEditing] = useState(false);
  const [failed, setFailed] = useState(false);

  useLayoutEffect(() => {
    configureAnalytics(true);
    return () => configureAnalytics(false);
  }, []);

  useEffect(() => {
    if (choice !== "allowed") return;
    if (path === "/") capture("landing_viewed");
    if (/^\/community\/[^/]+$/.test(path)) capture("community_project_viewed");
  }, [choice, path]);

  const publicDesign = /^\/community\/[^/]+$/.test(path);
  if (choice === "pending" || (path !== "/" && (!publicDesign || choice))) return null;
  function decide(allow: boolean) {
    const saved = chooseAnalytics(allow);
    setFailed(!saved);
    setEditing(!saved);
  }
  if (choice && !editing) return (
    <div className="bg-white p-3 text-center text-xs text-neutral-700">
      <button className="underline" onClick={() => setEditing(true)}>
        Product analytics settings ({choice === "allowed" ? "on" : "off"})
      </button>
    </div>
  );
  return (
    <aside aria-label="Optional product analytics" className="fixed inset-x-3 bottom-3 z-[150] mx-auto max-w-md rounded-2xl border border-neutral-200 bg-white p-5 text-sm text-neutral-900 shadow-xl">
      <strong>Help improve RoomSketch?</strong>
      <p className="my-3">Allow PostHog to measure actions like drawing a room and saving a plan using a random session ID and campaign labels. No design content or recordings. Change this choice at the bottom of the homepage.</p>
      {failed && <p role="alert">Could not save your preference. Check browser storage settings.</p>}
      <div className="flex gap-2">
        <button className="flex-1 rounded-full border py-2" onClick={() => decide(false)}>Decline</button>
        <button className="flex-1 rounded-full border py-2" onClick={() => decide(true)}>Allow</button>
      </div>
    </aside>
  );
}
