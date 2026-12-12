"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export default function StartSketchingCta() {
    const [expanded, setExpanded] = useState(false);
    const container = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const signIn = useRef<HTMLAnchorElement>(null);

    useEffect(() => {
        if (!expanded) return;
        signIn.current?.focus({ preventScroll: true });
        const dismiss = (event: PointerEvent) => {
            if (!container.current?.contains(event.target as Node)) setExpanded(false);
        };
        document.addEventListener("pointerdown", dismiss);
        return () => document.removeEventListener("pointerdown", dismiss);
    }, [expanded]);

    return (
        <div
            ref={container}
            className="relative inline-flex min-h-[50px] max-w-full items-center rounded-full bg-neutral-900 text-[14px] font-medium tracking-[-0.01em] text-white shadow-md"
            onBlur={event => {
                if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setExpanded(false);
            }}
            onKeyDown={event => {
                if (event.key === "Escape") {
                    setExpanded(false);
                    requestAnimationFrame(() => trigger.current?.focus());
                }
            }}
        >
            <button
                ref={trigger}
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded(true)}
                className={`group flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-3 rounded-full px-5 hover:bg-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-black sm:px-6 ${expanded ? "invisible" : ""}`}
            >
                Start sketching free
                <ArrowRight size={18} className="transition-transform group-hover:translate-x-1 motion-reduce:transition-none" />
            </button>
            {expanded && (
                <div role="group" aria-label="Choose how to get started" className="absolute inset-1 flex items-stretch gap-1">
                    <Link
                        ref={signIn}
                        href="/login?redirectTo=/dashboard"
                        className="flex flex-1 items-center justify-center rounded-full hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-white"
                    >
                        Sign in
                    </Link>
                    <Link
                        href="/projects/new"
                        prefetch={false}
                        aria-label="Start sketching"
                        className="group flex flex-[1.3] items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white text-black hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-black"
                    >
                        Sketch <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
                    </Link>
                </div>
            )}
        </div>
    );
}
