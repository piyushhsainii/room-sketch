'use client';

import Link from 'next/link';
import { CopyBlock, ManualTokenGuide } from '@/app/mcp/connection-guide';
import { SetupTabs, UseCaseTabs, ConnectionCheck, CliUsage } from './guide-tabs';
import { BrandHeader } from '@/app/mcp/brand-header';
import { useEffect, useState } from 'react';
import { BookOpen, ChevronDown, Code2, Download, ExternalLink, KeyRound, Layers3,
  Menu, MessageSquare, Plug, ShieldCheck, Terminal, X } from 'lucide-react';

const SECTIONS = [
  ['overview', 'Overview'], ['quick-start', 'Quick start'], ['cli', 'Design from the CLI'], ['tokens', 'Access tokens'], ['plugins', 'Local plugin'],
  ['use-cases', 'What you can build'], ['tools', 'Tool reference'], ['permissions', 'Access & limits'], ['troubleshooting', 'Troubleshooting'],
] as const;
const TOOLS = [
  ['get_capabilities', 'Read supported operations, units, and your account limits.'],
  ['list_projects', 'Find your projects, filtered to the access you granted.'],
  ['get_project', 'Inspect floors, rooms, roofs, furniture, fixtures, and the latest revision.'],
  ['create_project', 'Start a blank, editable project within your plan’s allowance.'],
  ['get_design_guidance', 'Read concise guidance or select detailed topics for the task.'],
  ['get_build_schema', 'Look up exact fields for the operations needed in a build.'],
  ['search_catalog / search_catalog_batch', 'Find objects, fixtures and materials. Batch several related searches when available.'],
  ['generate_furniture_glb', 'Generate a standalone GLB from a resizable preset or a box-and-cylinder assembly.'],
  ['preview_changes', 'Check a proposed edit batch without saving it. Use set_roof for flat, gable, hip, shed or compound roofs; discover fields with get_build_schema.'],
  ['apply_changes', 'Save validated requested edits using the preview receipt, revision and retry identifier.'],
  ['plan_workspace_design / preview_workspace_build / save_workspace_build', 'Plan and validate a complete workspace, then save requested designs automatically when they are ready.'],
  ['validate_project', 'Check room dimensions, opening bounds, and basic placement warnings.'],
  ['get_preview / render_preview', 'Inspect schematic SVG or PNG views of a saved design or draft.'],
  ['get_scene / get_room_summary', 'Inspect positions, sizes, finishes and estimated room clearances.'],
  ['compare_designs', 'Compare two or three proposals against the same brief, with previews and requirement coverage.'],
  ['check_routes', 'Check a sampled route between two floor points with a requested clearance.'],
  ['check_layout', 'Review heuristic collision, opening, circulation and lighting checks.'],
  ['list_archetypes / get_archetype', 'Explore supported room templates and their layout assumptions.'],
  ['create_room_from_archetype / furnish_room / apply_style', 'Preview a room layout, furniture or finishes, then apply with a revision check.'],
  ['add_outdoor_terrace / set_lighting_mood', 'Propose outdoor seating or change supported RGB strip lighting.'],
  ['list_revisions / get_revision / get_changes_since', 'Review saved history and changes since a known revision.'],
  ['restore_revision / undo_last_agent_change', 'Create a new revision from history or safely undo the latest agent change.'],
  ['propose_custom_object / create_custom_object', 'Review a procedural object proposal and create it after owner approval.'],
  ['duplicate_project / rename_project / archive_project', 'Organize owned projects and create private copies.'],
  ['export_project / get_job', 'Generate JSON, PNG, PDF, DXF or approximate GLB downloads.'],
];


export function McpDocs() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [active, setActive] = useState('overview');
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) setActive(entry.target.id);
    }, { rootMargin: '-100px 0px -65% 0px' });
    for (const [id] of SECTIONS) { const node = document.getElementById(id); if (node) observer.observe(node); }
    return () => observer.disconnect();
  }, []);
  return <>
    <a className="mcp-skip" href="#docs-main">Skip to content</a>
    <BrandHeader label="MCP guide">
      <nav aria-label="Main navigation"><Link href="/">Product</Link><Link href="/dashboard">Your projects</Link><Link className="mcp-button mcp-button-dark" href="/mcp">Connect your assistant</Link></nav>
      <button className="mcp-mobile-toggle" onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen ? 'Close guide navigation' : 'Open guide navigation'} aria-expanded={menuOpen} aria-controls="mcp-guide-navigation">{menuOpen ? <X size={20} /> : <Menu size={20} />}</button>
    </BrandHeader>
    <div className="mcp-docs-layout">
      <aside className={`mcp-sidebar ${menuOpen ? 'is-open' : ''}`} id="mcp-guide-navigation">
        <div className="mcp-sidebar-heading"><BookOpen size={16} /> RoomSketch guides</div>
        <div className="mcp-sidebar-group">MCP integration</div>
        <nav aria-label="MCP guide sections">{SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={active === id ? 'location' : undefined} onClick={() => { setActive(id); setMenuOpen(false); }}>{label}</a>)}</nav>
        <div className="mcp-sidebar-note"><Plug size={19} /><strong>Included on Free</strong><p>Connect your own assistant. Keep designing in RoomSketch.</p><Link href="/mcp">Manage connections</Link></div>
        <a className="mcp-sidebar-source" href="https://modelcontextprotocol.io/introduction" target="_blank" rel="noreferrer">About the protocol <ExternalLink size={12} /></a>
      </aside>

      <main id="docs-main" className="mcp-article">
        <section id="overview" className="mcp-doc-hero">
          <div className="mcp-breadcrumb">Guides <span>/</span> Integrations <span>/</span> MCP</div>
          <div className="mcp-eyebrow"><Plug size={14} /> MODEL CONTEXT PROTOCOL <span className="mcp-free-badge">Free plan included</span></div>
          <h1>Your floor plans.<br /><span>Your assistant.</span></h1>
          <p className="mcp-lead">Describe a room. Refine a layout. Try a new furniture arrangement. Connect Codex, Claude Code, Claude.ai or ChatGPT to your saved RoomSketch projects.</p>
          <div className="mcp-actions"><a className="mcp-button mcp-button-dark" href="#quick-start">Make your first connection</a><a className="mcp-button" href="#use-cases">Explore use cases</a></div>
          <div className="mcp-flow" aria-label="Your brief goes to your assistant, which uses MCP to edit a RoomSketch project">
            <div><MessageSquare size={20} /><strong>Your brief</strong><span>“Make room for a study.”</span></div><span className="mcp-flow-line" aria-hidden="true" />
            <div><Terminal size={20} /><strong>Your assistant</strong><span>Your connected client</span></div><span className="mcp-flow-line" aria-hidden="true" />
            <div><Layers3 size={20} /><strong>Your workspace</strong><span>A saved, editable design</span></div>
          </div>
          <p className="mcp-small">MCP gives your assistant tools to work with RoomSketch. Your assistant plans the changes; RoomSketch checks and saves them.</p>
        </section>

        <section id="quick-start" className="mcp-section">
          <span id="desktop" className="mcp-anchor-target" aria-hidden="true" />
          <div className="mcp-section-heading"><KeyRound size={20} /><h2>Connect with your RoomSketch account</h2></div>
          <p>Choose your assistant for setup instructions. Each client connects to the same hosted RoomSketch server.</p>
          <SetupTabs />
          <ConnectionCheck />
          <div className="mcp-note"><ShieldCheck size={19} /><p>Sign in with the RoomSketch account that owns your projects. Your assistant can access only the projects and tools your connection permits.</p></div>
        </section>
        <section id="cli" className="mcp-section">
          <div className="mcp-section-heading"><Terminal size={20} /><h2>Design from the CLI</h2></div>
          <CliUsage />
        </section>
        <section id="tokens" className="mcp-section">
          <div className="mcp-section-heading"><KeyRound size={20} /><h2>Connect with an access token</h2></div>
          <ManualTokenGuide />
        </section>
        <section id="plugins" className="mcp-section">
          <div className="mcp-section-heading"><Plug size={20} /><h2>Load the local Claude Code plugin</h2></div>
          <p>The ZIP includes RoomSketch’s MCP configuration and design instructions. Extract it, set up the token in your terminal, and run this command from the folder containing the extracted plugin.</p>
          <a className="mcp-button" href="/api/mcp/plugin-template" download><Download size={15} /> Download plugin template</a>
          <CopyBlock label="Start Claude Code with the plugin" value="claude --plugin-dir ./roomsketch-plugin" />
        </section>

        <section id="use-cases" className="mcp-section"><div className="mcp-section-heading"><MessageSquare size={20} /><h2>Choose a use case</h2></div>
          <p>Choose a workflow and copy its prompt into your connected assistant. It will check available tools first. Some capabilities depend on your plan and deployment settings.</p>
          <UseCaseTabs />
          <div className="mcp-note"><Layers3 size={19} /><p>Open the returned project link to review it in RoomSketch’s 2D and 3D editor. Save browser edits before asking your assistant to work. After it applies changes, review the update notification or load the latest saved revision. Loading latest can discard unsaved edits.</p></div>
        </section>

        <section id="tools" className="mcp-section"><div className="mcp-section-heading"><Code2 size={20} /><h2>The tools behind the conversation.</h2></div>
          <p>Your assistant discovers enabled tools when it connects. Availability depends on deployment settings, account permissions and plan.</p>
          <div className="mcp-table-scroll"><table><caption className="mcp-visually-hidden">RoomSketch MCP tools</caption><thead><tr><th scope="col">Tool</th><th scope="col">What it does</th></tr></thead><tbody>{TOOLS.map(([name, description]) => <tr key={name}><th scope="row"><code>{name}</code></th><td>{description}</td></tr>)}</tbody></table></div>
          <h3>What can be edited today?</h3><p>Rectangular and polygon rooms, shared wall vertices, hosted doors and windows, furniture, materials, lighting, brand signs, room themes, outdoor objects, and floors. Exactly matching polygon edges share one wall.</p>
          <p>Depending on enabled features, previews include schematic SVG or PNG views. Custom object proposals use boxes and cylinders and require owner approval before creation. GLB exports simplify some scene geometry.</p>
        </section>

        <section id="permissions" className="mcp-section"><div className="mcp-section-heading"><ShieldCheck size={20} /><h2>Free access. Clear boundaries.</h2></div>
          <div className="mcp-access-grid"><article><strong>Free + Pro</strong><p>No separate RoomSketch MCP subscription. Free includes one project; Pro follows its project allowance. Materials follow your plan.</p></article>
            <article><strong>Your account, your projects</strong><p>Browser sign-in requests access to your account projects. Use a manual token to limit access to selected project IDs.</p></article>
            <article><strong>Expiry & revocation</strong><p>OAuth access tokens refresh during a connection lasting up to 30 days. Manual tokens can last up to 90 days. Revoke access in Connections.</p></article>
            <article><strong>Edits are checked</strong><p>Revision conflicts prevent stale canonical saves. Batch validation checks dimensions and opening bounds; it is not a building-code assessment.</p></article></div>
          <p className="mcp-small">The pilot allows 120 authenticated requests per minute per token and up to 100 operations in one batch. Your assistant’s provider controls its own pricing and tool approvals.</p>
        </section>

        <section id="troubleshooting" className="mcp-section"><div className="mcp-section-heading"><BookOpen size={20} /><h2>Get back to designing.</h2></div>
          <div className="mcp-faq">{[
            ['The server is unavailable or connections are disabled.', 'Check that you are using the deployed RoomSketch URL. If Connections says the integration is disabled, contact the deployment administrator; a token cannot enable a disabled server.'],
            ['Browser sign-in did not open.', 'For Codex, run codex mcp login roomsketch. In Claude Code, open /mcp and choose Authenticate for RoomSketch. You can also choose Authenticate from your client’s MCP settings.'],
            ['My terminal says codex is not recognized.', 'Install Codex CLI using the official Codex CLI installation guide linked in Quick start, then open a new terminal and run codex --version. The executable must be available on your terminal’s PATH.'],
            ['The browser says 127.0.0.1 refused to connect.', 'The login command receives browser approval through a temporary local callback. Start codex mcp login roomsketch again on the computer running your browser, keep that terminal open, and approve access in the new browser tab. Wait for the terminal to confirm success.'],
            ['My assistant made a design, but it is missing from my dashboard.', 'Check that you are viewing the same RoomSketch account you approved. Ask the assistant for the project name, saved revision and private editor link, and confirm it used RoomSketch tools to create the project and apply the changes. A pending proposal or a local model file needs to be saved through RoomSketch before it appears in your dashboard.'],
            ['My token is not being accepted.', 'Check that it has not expired or been revoked. Set ROOMSKETCH_MCP_TOKEN in the same environment that starts your assistant, then restart it. Create a replacement token if you no longer have the original.'],
            ['My assistant cannot create a project.', 'Check for read and edit access, an account-wide token, and an available project slot. Free has one project. Ask the assistant to inspect an existing project before deciding whether to edit it.'],
            ['The project changed in another session.', 'Ask your assistant to read the latest revision and replan its changes. Save browser work before using MCP; do not force an older design over a newer one.'],
            ['My browser does not show the latest edits.', 'Reload the saved project after MCP changes. When live updates are enabled, review the update banner and choose Load latest. Save or recover your local draft before discarding edits.'],
            ['I cannot find RoomSketch in a plugin marketplace.', 'The downloadable Claude Code template runs locally. A public RoomSketch marketplace listing has not been published. Use the documented direct connection or local plugin path.'],
          ].map(([question, answer]) => <details key={question}><summary>{question}<ChevronDown size={16} aria-hidden="true" /></summary><p>{answer}</p></details>)}</div>
        </section>
        <footer className="mcp-doc-footer"><div><strong>Ready to make it yours?</strong><p>Connect your assistant and ask it to list your projects.</p></div><Link className="mcp-button mcp-button-dark" href="/mcp">Open Connections</Link></footer>
      </main>
      <aside className="mcp-toc" aria-label="On this page"><span>ON THIS PAGE</span>{SECTIONS.slice(1).map(([id, label]) => <a key={id} href={`#${id}`} aria-current={active === id ? 'location' : undefined}>{label}</a>)}<div><ShieldCheck size={16} /><p>Private by default.<br />Access you can revoke.</p></div></aside>
    </div>
  </>;
}
