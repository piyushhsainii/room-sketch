import Link from "next/link";
import { Plug } from "lucide-react";
import McpDemo from "./McpDemo";

export default function McpFeature() {
  return <section id="mcp" className="landing-mcp landing-grid" aria-labelledby="landing-mcp-title">
    <div className="landing-mcp-copy"><div className="landing-mcp-eyebrow"><Plug size={15} aria-hidden="true" /> ROOMSKETCH MCP <span>Included on Free</span></div>
      <h2 id="landing-mcp-title">A little conversation.<br />A whole new room.</h2>
      <p>Bring Codex or Claude Code into your design process. Start a floor plan, adjust room sizes, and try furniture layouts through conversation. Every saved change is editable in RoomSketch.</p>
      <ul><li>Start from a brief and real dimensions</li><li>Refine rooms, doors, windows, and furniture</li><li>Preview changes before your assistant saves them</li></ul>
      <div className="landing-mcp-actions"><Link href="/docs/mcp">Read the connection guide</Link><Link href="/docs/mcp#plugins">CLI + local plugin setup</Link></div>
      <p className="landing-mcp-fine">No separate RoomSketch MCP fee. Your plan limits and assistant provider’s costs still apply.</p>
    </div>
    <McpDemo />
  </section>;
}
