import { useEffect, useRef, useState, type ReactNode } from "react";
import { Armchair, Check, Eye, Grid2X2, Layers, MousePointer2, Tag, PersonStanding, ChevronDown, Gauge, Monitor, Sparkles, Lightbulb } from "lucide-react";
import { cn } from "@/lib/utils";
import { editorMenuTheme, menuButton, menuRow, menuSelected, menuSurface } from "./editor-menu-theme";
import { QualityControl } from '../workspace/QualityControl';

function DockButton({ active, expanded, disabled, onClick, icon, label, hint }: {
    active?: boolean; expanded?: boolean; disabled?: boolean; onClick: () => void; icon: ReactNode; label: string; hint?: string;
}) {
    return (
        <button type="button" disabled={disabled} aria-label={label} title={hint ?? label}
            aria-expanded={expanded} aria-pressed={expanded === undefined ? active : undefined}
            onClick={onClick}
            className={cn(menuButton, "px-2.5 sm:px-3", active ? "bg-neutral-900 text-white" : "text-neutral-700 hover:bg-neutral-100")}>
            {icon}
            <span className="hidden sm:inline">{label}</span>
        </button>
    );
}

function ToggleRow({ icon, label, checked, onChange }: {
    icon: ReactNode; label: string; checked: boolean; onChange: () => void;
}) {
    return (
        <button type="button" aria-pressed={checked} onClick={onChange}
            className={cn(menuRow, "flex w-full items-center gap-2 text-left", checked ? menuSelected : "text-neutral-700 hover:bg-neutral-50")}>
            {icon}<span className="flex-1">{label}</span>{checked && <Check size={16} aria-hidden="true" />}
        </button>
    );
}

function DisplaySection({title,icon,children}:{title:string;icon:ReactNode;children:ReactNode}) {
    return <details className="group border-b border-neutral-100 last:border-0">
        <summary className={cn(menuRow,"flex cursor-pointer list-none items-center gap-2 font-medium text-neutral-800 hover:bg-neutral-50 [&::-webkit-details-marker]:hidden")}>
            {icon}<span className="flex-1">{title}</span><ChevronDown size={14} aria-hidden="true" className="text-neutral-400 transition-transform group-open:rotate-180"/>
        </summary>
        <div className="pb-2 pt-1">{children}</div>
    </details>;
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
    const displayRef = useRef<HTMLDivElement>(null);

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
                <DockButton active={displayOpen} expanded={displayOpen} onClick={() => setDisplayOpen(open => !open)}
                    label="Display" icon={<Grid2X2 size={16} aria-hidden="true" />} />
                {displayOpen && (
                    <div role="group" aria-label="Display options" className={cn(menuSurface, "absolute bottom-full right-0 z-10 mb-2 grid max-h-[calc(100dvh-11rem)] w-64 max-w-[calc(100vw-2rem)] gap-1 overflow-y-auto overscroll-contain")}>
                        <DisplaySection title="Grid" icon={<Grid2X2 size={16} aria-hidden="true"/>}>
                            <ToggleRow label="Furniture" checked={showFurniture} onChange={onToggleShowFurniture} icon={<Armchair size={16} aria-hidden="true" />} />
                            <ToggleRow label="Textures" checked={showTextures} onChange={onToggleShowTextures} icon={<Layers size={16} aria-hidden="true" />} />
                            <ToggleRow label="Labels" checked={showLabels} onChange={onToggleShowLabels} icon={<Tag size={16} aria-hidden="true" />} />
                            {practicalToolsSlot}
                        </DisplaySection>
                        <DisplaySection title="Scene Quality" icon={<Gauge size={16} aria-hidden="true"/>}>
                            <QualityControl hideLabel />
                            <ToggleRow label="Lights" checked={lightsEnabled} onChange={onToggleLights} icon={<Lightbulb size={16} aria-hidden="true" />} />
                        </DisplaySection>
                        <DisplaySection title="Display Mode" icon={<Monitor size={16} aria-hidden="true"/>}>
                            <ToggleRow label="Standard" checked={!photorealistic}
                                onChange={()=>{if(photorealistic)onTogglePhotorealistic?.()}} icon={<Monitor size={16} aria-hidden="true"/>}/>
                            {onTogglePhotorealistic && process.env.NEXT_PUBLIC_PHOTOREALISTIC !== '0' && <>
                                <button type="button" aria-pressed={!!photorealistic} disabled={!photorealistic&&photorealisticUnavailable}
                                    onClick={()=>{if(!photorealistic)onTogglePhotorealistic()}}
                                    className={cn(menuRow,"flex w-full items-center gap-2 text-left disabled:cursor-not-allowed disabled:opacity-40",photorealistic?menuSelected:"text-neutral-700 hover:bg-neutral-50")}>
                                    <Sparkles size={16} aria-hidden="true"/><span className="flex-1">Photorealistic</span>{photorealistic&&<Check size={16} aria-hidden="true"/>}
                                </button>
                                <p className="px-3 pt-1 text-xs leading-relaxed text-neutral-500">{photorealisticUnavailable
                                    ? "Available in Solid preview when 3D editing is off."
                                    : "Refines the lighting and reflections while you pause."}</p>
                            </>}
                        </DisplaySection>
                        {onOpenProjectTools && <button type="button" className={cn(menuRow, "text-left text-neutral-700 hover:bg-neutral-100")}
                            onClick={() => { setDisplayOpen(false); onOpenProjectTools() }}>Project tools</button>}
                    </div>
                )}
            </div>
            {cameraViewPickerSlot}
            <DockButton active={previewOpen} onClick={onTogglePreview} label="Preview" icon={<Eye size={16} aria-hidden="true" />} />
        </div>
    );
}
