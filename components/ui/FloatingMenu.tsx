import { useEffect, useRef, useState, type ReactNode } from "react";
import { Armchair, Check, Eye, Grid2X2, Layers, MousePointer2, Notebook, Tag, PersonStanding } from "lucide-react";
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

export function FloatingMenu({
    photorealistic, photorealisticUnavailable, onTogglePhotorealistic,
    walkMode, onToggleWalkMode, interactiveMode, onToggleInteractive,
    showFurniture, onToggleShowFurniture, showLabels, onToggleShowLabels,
    showTextures, onToggleShowTextures,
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
                    <div role="group" aria-label="Display options" className={cn(menuSurface, "absolute top-full right-0 z-10 mt-2 grid w-56 gap-1")}>
                        <div className={cn(menuRow, "flex items-center gap-2 text-neutral-500")}><Grid2X2 size={16} aria-hidden="true" />Grid</div>
                        <ToggleRow label="Furniture" checked={showFurniture} onChange={onToggleShowFurniture} icon={<Armchair size={16} aria-hidden="true" />} />
                        <ToggleRow label="Textures" checked={showTextures} onChange={onToggleShowTextures} icon={<Layers size={16} aria-hidden="true" />} />
                        <ToggleRow label="Labels" checked={showLabels} onChange={onToggleShowLabels} icon={<Tag size={16} aria-hidden="true" />} />
                        <div className={cn(menuRow, "flex items-center gap-2 text-neutral-500")}><Notebook size={16} aria-hidden="true" />Floor plan annotations</div>
                        {practicalToolsSlot}
                        <QualityControl />
                        {onTogglePhotorealistic && process.env.NEXT_PUBLIC_PHOTOREALISTIC !== '0' &&
                            <div className="border-t border-neutral-200 px-2 py-2">
                                <button type="button" aria-pressed={photorealistic} disabled={!photorealistic && photorealisticUnavailable}
                                    onClick={() => { setDisplayOpen(false); onTogglePhotorealistic() }}
                                    className={cn(menuRow, "w-full bg-neutral-100 text-left font-medium disabled:opacity-50")}>
                                    {photorealistic ? "Return to Standard" : "Enable real-time path tracing"}
                                </button>
                                <p className="px-2 pt-1 text-xs text-neutral-600">
                                    {photorealisticUnavailable ? "Open the Solid preview and exit 3D editing to enable path tracing." :
                                        "Path tracing stays on as you move and refines when you stop. A powerful GPU is recommended."}
                                </p>
                            </div>}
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
