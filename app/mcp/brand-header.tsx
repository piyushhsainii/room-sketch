import Link from 'next/link';

export function BrandHeader({ label, children }: { label: string; children?: React.ReactNode }) {
  return <header className="mcp-header">
    <Link className="mcp-brand" href="/" aria-label="RoomSketch home">
      <img src="/room-sketch-logo-removebg-preview.png" alt="" width={34} height={34} />
      <span>roomsketch</span>
    </Link>
    <span className="mcp-header-divider" />
    <span className="mcp-header-label">{label}</span>
    {children}
  </header>;
}
