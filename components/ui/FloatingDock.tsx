"use client";

import { useEffect, useEffectEvent, useId, type ReactNode, type Ref } from "react";
import { cn } from "@/lib/utils";

type DockItem = {
    id: string;
    title: string;
    icon: ReactNode;
    onClick: () => void;
    shortcut?: '1' | '2' | '3' | '4';
    controls?: string;
    buttonRef?: Ref<HTMLButtonElement>;
};

export function FloatingDock({ items, activeId, shortcutsEnabled = true, compact=false }: {
    items: DockItem[]; activeId?: string | null; shortcutsEnabled?: boolean; compact?:boolean;
}) {
    const tooltipId = useId();
    const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
        if (event.defaultPrevented || event.repeat || event.isComposing || !event.altKey ||
            event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.target instanceof HTMLElement && (event.target.isContentEditable ||
            event.target.closest('input, textarea, select, [role="textbox"], dialog, [role="dialog"]'))) return;
        const item = items.find(entry => entry.shortcut && event.code === `Digit${entry.shortcut}`);
        if (item) {
            event.preventDefault();
            item.onClick();
        }
    });
    useEffect(() => {
        if (!shortcutsEnabled) return;
        const onKeyDown = (event: KeyboardEvent) => handleShortcut(event);
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [shortcutsEnabled]);

    return (
        <div role="group" aria-label="Editor panels" className="flex items-center gap-1 rounded-2xl border border-neutral-200 bg-white p-1.5 shadow-sm">
            {items.map(item => {
                const active = item.id === activeId;
                const shortcut = shortcutsEnabled && item.shortcut ? `Alt+${item.shortcut}` : undefined;
                const description = `${tooltipId}-${item.id}`;
                return (
                    <button
                        key={item.id}
                        ref={item.buttonRef}
                        type="button"
                        aria-label={item.title}
                        title={shortcut ? `${item.title} · ${shortcut}` : item.title}
                        aria-describedby={description}
                        aria-keyshortcuts={shortcut}
                        aria-expanded={active}
                        aria-controls={item.controls}
                        onClick={item.onClick}
                        className={cn(
                            "group relative inline-flex h-11 items-center justify-center gap-2 rounded-xl xl:px-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900",
                            compact ? "min-w-9 px-2 sm:min-w-11 sm:px-2.5" : "min-w-11 px-2.5",
                            active ? "bg-neutral-900 text-white" : "text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950",
                        )}
                    >
                        <span aria-hidden="true" className="grid size-5 place-items-center">{item.icon}</span>
                        <span className="hidden text-xs font-medium xl:inline">{item.title}</span>
                        <span id={description} role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-3 hidden -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs text-neutral-800 shadow-sm group-hover:flex group-focus-visible:flex">
                            {item.title}
                            {shortcut && <kbd className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono">{shortcut}</kbd>}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}
