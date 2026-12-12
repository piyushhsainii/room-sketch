import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Armchair, Check, Eye, Grid2X2, Layers, MousePointer2, Tag, PersonStanding, ChevronDown, Gauge, Monitor, Sparkles, Lightbulb } from "lucide-react";
import { cn } from "@/lib/utils";
import { editorMenuTheme, menuButton, menuRow, menuSelected, menuSurface } from "./editor-menu-theme";
import { QualityControl } from '../workspace/QualityControl';

function DockButton({ active, expanded, controls, disabled, onClick, icon, label, hint }: {
    active?: boolean; expanded?: boolean; controls?: string; disabled?: boolean; onClick: () => void; icon: ReactNode; label: string; hint?: string;
}) {
    return (
        <button type="button" disabled={disabled} aria-label={label} title={hint ?? label}
            aria-expanded={expanded} aria-controls={controls} aria-pressed={expanded === undefined ? active : undefined}
            onClick={onClick}
            className={cn(menuButton, "px-2.5 sm:px-3", active ? "bg-neutral-900 text-white" : "text-neutral-700 hover:bg-neutral-100")}>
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
    previewOpen, onTogglePreview, cameraViewPickerSlot, practicalToolsSlot, onOpenProjectTools,
}: {
    photorealistic?: boolean;
    photorealisticUnavailable?: boolean;
    onTogglePhotorealistic?: () => void;
    walkMode: boolean;
    onToggleWalkMode: () => void;
    interactiveMode: boolean;
    onToggleInteractive: () => void;
    showFurniture: boolean;
    onToggleShowFurniture: () => void;
    showLabels: boolean;
    onToggleShowLabels: () => void;
    lightsEnabled: boolean;
    onToggleLights: () => void;
    showTextures: boolean;
    onToggleShowTextures: () => void;
    previewOpen: boolean;
    onTogglePreview: () => void;
    cameraViewPickerSlot: ReactNode;
    practicalToolsSlot?: ReactNode;
    onOpenProjectTools?: () => void;
}) {
    const [displayOpen, setDisplayOpen] = useState(false);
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
        document.addEventListener("pointerdown", dismiss);
        return () => document.removeEventListener("pointerdown", dismiss);
    }, [displayOpen]);

    return (
        <div role="group" aria-label="3D preview controls" className={cn(menuSurface, "flex items-center gap-1 shadow-sm")} style={{ fontFamily: editorMenuTheme.font }}>
            <DockButton active={walkMode} disabled={interactiveMode} onClick={onToggleWalkMode}
                hint={interactiveMode ? "Exit Edit in 3D to use Walk Mode" : undefined}
                label={walkMode ? "Exit Walk" : "Walk Mode"} icon={<PersonStanding size={16} aria-hidden="true" />} />
            <DockButton active={interactiveMode} onClick={onToggleInteractive}
                label="Edit in 3D" hint="Select, move, and rotate objects in the 3D preview" icon={<MousePointer2 size={16} aria-hidden="true" />} />
            <div ref={displayRef} className="relative" onKeyDown={event => {
                if (event.key === "Escape" && displayOpen) {
                    event.stopPropagation();
                    setDisplayOpen(false);
                    displayRef.current?.querySelector("button")?.focus();
                }
            }}>
                <DockButton active={displayOpen} expanded={displayOpen} controls={displayOpen ? displayId : undefined} onClick={() => setDisplayOpen(open => !open)}
                    label="Display" icon={<Grid2X2 size={16} aria-hidden="true" />} />
                {displayOpen && (
                    <div id={displayId} role="group" aria-label="Display options" className={cn(menuSurface, "absolute bottom-full right-0 z-10 mb-2 w-72 max-h-[calc(100dvh-11rem)] max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain")}>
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
                        <DisplaySection title="Display Mode" description="Choose how the scene is rendered." icon={<Monitor size={16} aria-hidden="true"/>}>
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
                        </DisplaySection>
                        {onOpenProjectTools && <button type="button" className={cn(menuRow, "text-left text-neutral-700 hover:bg-neutral-100")}
                            onClick={() => { setDisplayOpen(false); onOpenProjectTools() }}>Project tools</button>}
                        {feedback && <p aria-hidden="true" className="border-t border-neutral-100 px-3 py-2 text-xs text-neutral-600">{feedback}</p>}
                    </div>
                )}
            </div>
            {cameraViewPickerSlot}
            <DockButton active={previewOpen} onClick={onTogglePreview} label="Preview" icon={<Eye size={16} aria-hidden="true" />} />
            <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">{feedback}</span>
        </div>
    );
}
