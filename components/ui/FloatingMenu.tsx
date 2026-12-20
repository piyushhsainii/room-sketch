import { LayoutGroup, MotionConfig, motion } from "motion/react";
import { createContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Armchair, Check, Grid2X2, Layers, MousePointer2, Tag, PersonStanding, ChevronDown, Gauge, Monitor, Sparkles, Lightbulb } from "lucide-react";
import { cn } from "@/lib/utils";
import { editorMenuTheme, menuButton, menuRow, menuSelected, menuSurface } from "./editor-menu-theme";
import { QualityControl } from '../workspace/QualityControl';

function displayPlacementFor(rect: DOMRect) {
    const below = window.innerHeight - rect.bottom;
    const above = rect.top;
    const down = below > above;
    const width = Math.min(288, window.innerWidth - 32);
    const left = Math.max(16, Math.min(rect.right - width, window.innerWidth - width - 16));
    return { down, width, left: left - rect.left, maxHeight: Math.max(100, (down ? below : above) - 16), originX: rect.left + rect.width / 2 - left };
}

export const DockViewsContext = createContext<((open: boolean) => void) | null>(null);

function DockButton({ active, pill = active, expanded, controls, disabled, onClick, icon, label, hint }: {
    active?: boolean; pill?: boolean; expanded?: boolean; controls?: string; disabled?: boolean; onClick: () => void; icon: ReactNode; label: string; hint?: string;
}) {
    return (
        <button type="button" disabled={disabled} aria-label={label} title={hint ?? label}
            aria-expanded={expanded} aria-controls={controls} aria-pressed={expanded === undefined ? active : undefined}
            onClick={onClick}
            className={cn(menuButton, "relative isolate px-2.5 sm:px-3 motion-safe:active:scale-[.97]", pill ? "text-white" : active ? "bg-neutral-100 text-neutral-900" : "text-neutral-700 hover:bg-neutral-100")}>
            {pill && <motion.span layoutId="dock-pill" className="absolute inset-0 -z-10 rounded-xl bg-neutral-900" transition={{ type: "spring", stiffness: 480, damping: 38 }} />}
            {icon}
            <span className="hidden sm:inline">{label}</span>
        </button>
    );
}

function ToggleRow({ icon, label, checked, onChange, choice = false }: {
    icon: ReactNode; label: string; checked: boolean; onChange: () => void; choice?: boolean;
}) {
    return (
        <button type="button" aria-pressed={checked} onClick={onChange}
            className={cn(menuRow, "flex w-full items-center gap-2 text-left", checked ? menuSelected : "text-neutral-700 hover:bg-neutral-50")}>
            {icon}<span className="flex-1">{label}</span>
            <span aria-hidden="true" className="flex min-w-12 items-center justify-end gap-1 text-xs font-medium">
                {checked && <Check size={14} />} {choice ? (checked ? "Selected" : "") : (checked ? "On" : "Off")}
            </span>
        </button>
    );
}

function DisplaySection({title,description,icon,children}:{title:string;description:string;icon:ReactNode;children:ReactNode}) {
    const [open, setOpen] = useState(false);
    const id = useId();
    return <section className="border-b border-neutral-200 py-1 last:border-0">
        <h3>
            <button type="button" id={`${id}-heading`} aria-expanded={open} aria-controls={`${id}-content`}
                onClick={() => setOpen(value => !value)}
                className={cn(menuRow,"flex w-full items-center gap-2.5 text-left font-semibold text-neutral-900 hover:bg-neutral-50")}>
                {icon}<span className="flex-1">{title}</span>
                <ChevronDown size={14} aria-hidden="true" className={cn("text-neutral-500", open && "rotate-180")} />
            </button>
        </h3>
        <div id={`${id}-content`} aria-labelledby={`${id}-heading`} hidden={!open} className="space-y-1 pb-3 pt-1">
            <p className="px-3 pb-1 text-xs leading-5 text-neutral-500">{description}</p>
            {children}
        </div>
    </section>;
}

export function FloatingMenu({
    photorealistic, photorealisticUnavailable, onTogglePhotorealistic,
    walkMode, onToggleWalkMode, interactiveMode, onToggleInteractive,
    showFurniture, onToggleShowFurniture, showLabels, onToggleShowLabels,
    showTextures, onToggleShowTextures, lightsEnabled, onToggleLights,
    cameraViewPickerSlot, practicalToolsSlot, onOpenProjectTools, onOpenReview,
}: {
    photorealistic?: boolean;
    photorealisticUnavailable?: boolean;
    onTogglePhotorealistic?: () => void;
    walkMode: boolean;
    onToggleWalkMode: () => void;
    interactiveMode: boolean;
    onToggleInteractive?: () => void;
    showFurniture: boolean;
    onToggleShowFurniture: () => void;
    showLabels: boolean;
    onToggleShowLabels: () => void;
    lightsEnabled: boolean;
    onToggleLights: () => void;
    showTextures: boolean;
    onToggleShowTextures: () => void;
    cameraViewPickerSlot?: ReactNode;
    practicalToolsSlot?: ReactNode;
    onOpenProjectTools?: () => void;
    onOpenReview?: () => void;
}) {
    const [displayOpen, setDisplayOpen] = useState(false);
    const [viewsOpen, setViewsOpen] = useState(false);
    const [displayPlacement, setDisplayPlacement] = useState({ down: false, width: 288, left: 0, maxHeight: 420, originX: 0 });
    const [feedback, setFeedback] = useState('');
    const displayId = useId();
    const displayRef = useRef<HTMLDivElement>(null);
    const announceToggle = (action: () => void, message: string) => {
        action();
        setFeedback(message);
    };

    useEffect(() => {
        if (!displayOpen) return;
        function dismiss(event: PointerEvent) {
            if (event.target instanceof Node && !displayRef.current?.contains(event.target)) setDisplayOpen(false);
        }
        function reposition() {
            const rect = displayRef.current?.getBoundingClientRect();
            if (rect) setDisplayPlacement(displayPlacementFor(rect));
        }
        document.addEventListener("pointerdown", dismiss);
        window.addEventListener("resize", reposition);
        return () => {
            document.removeEventListener("pointerdown", dismiss);
            window.removeEventListener("resize", reposition);
        };
    }, [displayOpen]);

    return (
        <MotionConfig reducedMotion="user"><LayoutGroup><DockViewsContext.Provider value={setViewsOpen}><div role="group" aria-label="3D preview controls" className={cn(menuSurface, "flex items-center gap-1 shadow-sm")} style={{ fontFamily: editorMenuTheme.font }}>
            <DockButton active={walkMode} pill={walkMode && !displayOpen && !viewsOpen} disabled={interactiveMode} onClick={onToggleWalkMode}
                hint={interactiveMode ? "Exit Select mode to use Walk Mode" : undefined}
                label={walkMode ? "Exit Walk" : "Walk Mode"} icon={<PersonStanding size={16} aria-hidden="true" />} />
            {onToggleInteractive && <DockButton active={interactiveMode} pill={interactiveMode && !displayOpen && !viewsOpen} onClick={onToggleInteractive}
                label="Select" hint="Select, move, and rotate objects in the 3D preview" icon={<MousePointer2 size={16} aria-hidden="true" />} />}
            <div ref={displayRef} className="relative" onKeyDown={event => {
                if (event.key === "Escape" && displayOpen) {
                    event.stopPropagation();
                    setDisplayOpen(false);
                    displayRef.current?.querySelector("button")?.focus();
                }
            }}>
                <DockButton active={displayOpen} pill={displayOpen && !viewsOpen} expanded={displayOpen} controls={displayOpen ? displayId : undefined} onClick={() => {
                    const rect = displayRef.current?.getBoundingClientRect();
                    if (rect) setDisplayPlacement(displayPlacementFor(rect));
                    setDisplayOpen(open => !open);
                }}
                    label="Display" icon={<Grid2X2 size={16} aria-hidden="true" />} />
                {displayOpen && (
                    <div id={displayId} role="group" aria-label="Display options" className={cn(menuSurface, "menu-origin-enter absolute z-10 overflow-y-auto overscroll-contain", displayPlacement.down ? "top-full mt-2" : "bottom-full mb-2")}
                        style={{ left: displayPlacement.left, width: displayPlacement.width, maxHeight: displayPlacement.maxHeight, transformOrigin: `${displayPlacement.originX}px ${displayPlacement.down ? "top" : "bottom"}` }}>
                        <div className="px-3 pb-2 pt-2"><h2 className="text-sm font-semibold text-neutral-950">Display options</h2>
                            <p className="mt-1 text-xs text-neutral-500">Adjust your 3D preview.</p></div>
                        <DisplaySection title="Visibility" description="Choose what appears in the preview." icon={<Grid2X2 size={16} aria-hidden="true"/>}>
                            <ToggleRow label="Furniture" checked={showFurniture} onChange={() => announceToggle(onToggleShowFurniture, showFurniture ? "Furniture hidden." : "Furniture shown.")} icon={<Armchair size={16} aria-hidden="true" />} />
                            <ToggleRow label="Textures" checked={showTextures} onChange={() => announceToggle(onToggleShowTextures, showTextures ? "Textures hidden." : "Textures shown.")} icon={<Layers size={16} aria-hidden="true" />} />
                            <ToggleRow label="Labels" checked={showLabels} onChange={() => announceToggle(onToggleShowLabels, showLabels ? "Labels hidden." : "Labels shown.")} icon={<Tag size={16} aria-hidden="true" />} />
                            {practicalToolsSlot}
                        </DisplaySection>
                        <DisplaySection title="Scene Quality" description="Balance detail and performance on this device." icon={<Gauge size={16} aria-hidden="true"/>}>
                            <QualityControl hideLabel />
                        </DisplaySection>
                        <DisplaySection title="Lights" description="Control scene lighting. Light icons are controlled separately in the preview." icon={<Lightbulb size={16} aria-hidden="true"/>}>
                            <ToggleRow label="Scene lighting" checked={lightsEnabled} onChange={() => announceToggle(onToggleLights, lightsEnabled ? "Scene lighting off." : "Scene lighting on.")} icon={<Lightbulb size={16} aria-hidden="true" />} />
                        </DisplaySection>
                        {onTogglePhotorealistic && <DisplaySection title="Display Mode" description="Choose how the scene is rendered." icon={<Monitor size={16} aria-hidden="true"/>}>
                            <ToggleRow label="Standard" checked={!photorealistic} choice
                                onChange={()=>{if(photorealistic && onTogglePhotorealistic) announceToggle(onTogglePhotorealistic, "Standard display selected.")}} icon={<Monitor size={16} aria-hidden="true"/>}/>
                            {onTogglePhotorealistic && process.env.NEXT_PUBLIC_PHOTOREALISTIC !== '0' && <>
                                <button type="button" aria-pressed={!!photorealistic} disabled={!photorealistic&&photorealisticUnavailable}
                                    aria-describedby={`${displayId}-photorealistic-hint`}
                                    onClick={() => {
                                        if (photorealistic) return;
                                        announceToggle(onTogglePhotorealistic, "Photorealistic display selected.");
                                        setDisplayOpen(false);
                                        displayRef.current?.querySelector("button")?.focus();
                                    }}
                                    className={cn(menuRow,"flex w-full items-center gap-2 text-left disabled:cursor-not-allowed disabled:opacity-40",photorealistic?menuSelected:"text-neutral-700 hover:bg-neutral-50")}>
                                    <Sparkles size={16} aria-hidden="true"/><span className="flex-1">Photorealistic</span>{photorealistic&&<Check size={16} aria-hidden="true"/>}
                                </button>
                                <p id={`${displayId}-photorealistic-hint`} className="px-3 pt-1 text-xs leading-relaxed text-neutral-500">{photorealisticUnavailable
                                    ? "Available in Solid preview when 3D editing is off."
                                    : "Refines the lighting and reflections while you pause."}</p>
                            </>}
                        </DisplaySection>}
                        {onOpenReview && <button type="button" className={cn(menuRow, "text-left text-neutral-700 hover:bg-neutral-100")}
                            onClick={() => { setDisplayOpen(false); onOpenReview() }}>Design Intelligence</button>}
                        {onOpenProjectTools && <button type="button" className={cn(menuRow, "text-left text-neutral-700 hover:bg-neutral-100")}
                            onClick={() => { setDisplayOpen(false); onOpenProjectTools() }}>Project tools</button>}
                        {feedback && <p aria-hidden="true" className="border-t border-neutral-100 px-3 py-2 text-xs text-neutral-600">{feedback}</p>}
                    </div>
                )}
            </div>
            {cameraViewPickerSlot}
            <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">{feedback}</span>
        </div></DockViewsContext.Provider></LayoutGroup></MotionConfig>
    );
}
