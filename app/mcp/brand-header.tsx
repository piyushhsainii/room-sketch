import { RoomSketchLogo } from "@/components/ui/RoomSketchLogo";
import Link from 'next/link';

export function BrandHeader({ label, children }: { label: string; children?: React.ReactNode }) {
  return <header className="mcp-header">
    <Link className="mcp-brand" href="/" aria-label="RoomSketch home">
      <RoomSketchLogo alt="" className="max-[480px]:w-28" />
    </Link>
    <span className="mcp-header-divider" />
    <span className="mcp-header-label">{label}</span>
    {children}
  </header>;
}
