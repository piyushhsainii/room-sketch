import { Check, Minus } from "lucide-react";
import Link from "next/link";

const rows = [
  ["Work in your browser", "Open and start designing", "Desktop or web, varies", "Usually available"],
  ["Live 2D + 3D editing", "One plan, always in sync", "Depends on the workflow", "Often limited to 2D"],
  ["Walk Mode + X-ray", "Explore inside and through walls", "May need extra tools", "Usually unavailable"],
  ["Walls, openings + floors", "Solid, railing, open; multiple floors", "Detailed manual setup", "Basic layout tools"],
  ["Materials + lighting", "Room finishes and scene lighting", "Rendering setup varies", "Often basic styling"],
  ["2D plan exports", "SVG, PNG and PDF", "Formats vary by app", "Formats vary by plan"],
  ["3D snapshot exports", "Top-down, isometric, front + side", "Set up views individually", "Often unavailable"],
  ["Presentation sets", "Download 2D + 3D together as ZIP", "Assemble files separately", "Export options vary"],
  ["Share an interactive model", "Browser link, no viewer account", "May need a separate viewer", "Often a static image"],
  ["Design with an AI assistant", "MCP tools for Codex + Claude Code", "Integrations vary", "Integrations vary"],
  ["Get started", "Free plan available", "Pricing varies", "Free or paid plans"],
];

export default function ComparisonStrip() {
  return (
    <section className="comparison-section landing-grid" aria-labelledby="comparison-title">
      <div className="comparison-heading">
        <span className="section-kicker">How it stacks up</span>
        <h2 id="comparison-title">From first line to final walkthrough.</h2>
        <p>Plan, explore, and present your space in one place. Fewer handoffs between drawing tools, renderers, and presentation apps.</p>
      </div>
      <div className="comparison-panel" role="region" aria-label="Feature comparison; scroll horizontally for all columns" tabIndex={0}>
        <table className="comparison-table">
          <caption className="sr-only">RoomSketch compared with typical CAD and static floor-plan workflows</caption>
          <thead>
            <tr>
              <th scope="col">Your workflow</th>
              <th scope="col" className="comparison-primary"><span className="comparison-brand">RoomSketch</span><span className="comparison-subtitle">One connected workspace</span></th>
              <th scope="col">Traditional CAD</th>
              <th scope="col">Static floor-plan tools</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([feature, roomsketch, cad, staticTool]) => (
              <tr key={feature}>
                <th scope="row">{feature}</th>
                <td className="comparison-primary"><span className="comparison-value"><Check size={16} strokeWidth={1.8} aria-hidden="true" /><span>{roomsketch}</span></span></td>
                <td><span className="comparison-value"><Minus size={14} aria-hidden="true" /><span>{cad}</span></span></td>
                <td><span className="comparison-value"><Minus size={14} aria-hidden="true" /><span>{staticTool}</span></span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="comparison-note">A general workflow comparison; individual tools differ. RoomSketch features depend on your plan. <Link href="/#pricing">Compare plans <span aria-hidden="true">↗</span></Link></p>
    </section>
  );
}
