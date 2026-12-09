'use client';

import { useId, useState, type ReactNode } from 'react';
import { CopyBlock } from '@/app/mcp/connection-guide';
import { PUBLIC_MCP_ENDPOINT } from '@/mcp/public-endpoint';

function GuideTabs({ label, tabs }: { label: string; tabs: { id: string; label: string; content: ReactNode }[] }) {
  const prefix = useId();
  const [selected, setSelected] = useState(tabs[0].id);
  return <div className="mcp-guide-tabs">
    <div role="tablist" aria-label={label} className="mcp-tab-list">
      {tabs.map((tab, index) => <button key={tab.id} type="button" role="tab"
        id={prefix + tab.id} aria-controls={prefix + tab.id + '-panel'} aria-selected={selected === tab.id}
        tabIndex={selected === tab.id ? 0 : -1} onClick={() => setSelected(tab.id)}
        onKeyDown={event => {
          if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
            : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
          setSelected(tabs[next].id);
          document.getElementById(prefix + tabs[next].id)?.focus();
        }}>{tab.label}</button>)}
    </div>
    {tabs.map(tab => <div key={tab.id} role="tabpanel" id={prefix + tab.id + '-panel'}
      aria-labelledby={prefix + tab.id} hidden={selected !== tab.id} tabIndex={0} className="mcp-tab-panel">{tab.content}</div>)}
  </div>;
}

export function SetupTabs() {
  return <GuideTabs label="Choose your assistant" tabs={[
    { id: 'codex', label: 'Codex', content: <>
      <h3>Connect Codex</h3><p>Run these commands in your local terminal. Sign in to RoomSketch in the browser and approve access.</p>
      <p>Install Codex CLI first if needed, then open a new terminal and check <code>codex --version</code>. <a href="https://learn.chatgpt.com/docs/codex/cli" target="_blank" rel="noreferrer">Codex CLI installation guide ↗</a></p>
      <p>Run the commands below one at a time. The first saves the RoomSketch server URL; the second signs in to that saved server. If RoomSketch is already configured, run <code>codex mcp get roomsketch</code> and confirm its URL matches <code>{PUBLIC_MCP_ENDPOINT}</code> before signing in or replacing the configuration.</p>
      <CopyBlock label="Terminal · Connect and sign in" value={`codex mcp add roomsketch --url ${PUBLIC_MCP_ENDPOINT}\ncodex mcp login roomsketch`} />
      <p>Keep this terminal open during browser approval. Check the RoomSketch account shown on the approval page. A return to <code>127.0.0.1</code> is expected. Wait for the terminal to confirm a successful login.</p>
      <p>Then follow <a href="#cli">Design from the CLI</a> to start a conversation and create your first saved project.</p>
      <details><summary>Copy a setup prompt for Codex</summary><p>Use a local Codex session with terminal access and complete browser approval yourself.</p>
        <CopyBlock label="Assistant setup prompt" value={`Connect RoomSketch MCP to this local Codex installation. Check for an existing roomsketch server and show its configuration before changing it. Otherwise run: codex mcp add roomsketch --url ${PUBLIC_MCP_ENDPOINT}. Then guide me through codex mcp login roomsketch. Wait for browser approval and verify with a read-only capabilities call. Keep tokens out of chat.`} />
      </details>
      <p>In desktop or IDE settings, you can also add the server URL as a Streamable HTTP connection and choose Authenticate.</p>
      <CopyBlock label="Server URL" value={PUBLIC_MCP_ENDPOINT} />
      <p className="mcp-small"><a href="https://learn.chatgpt.com/docs/extend/mcp?surface=cli" target="_blank" rel="noreferrer">Codex MCP guide ↗</a></p>
    </> },
    { id: 'claude-code', label: 'Claude Code', content: <>
      <h3>Connect Claude Code</h3><p>Add RoomSketch from your terminal.</p>
      <CopyBlock label="Terminal · Add RoomSketch" value={`claude mcp add --transport http --scope user roomsketch ${PUBLIC_MCP_ENDPOINT}`} />
      <p>Open Claude Code, run <code>/mcp</code>, choose RoomSketch, and select Authenticate. Sign in to RoomSketch and approve access.</p>
      <CopyBlock label="Open Claude Code" value="claude" /><CopyBlock label="Inside Claude Code" value="/mcp" />
      <p className="mcp-small"><a href="https://code.claude.com/docs/en/mcp" target="_blank" rel="noreferrer">Claude Code MCP guide ↗</a></p>
    </> },
    { id: 'claude-ai', label: 'Claude.ai', content: <>
      <h3>Connect Claude.ai</h3>
      <ol className="mcp-setup-steps"><li>Open Customize → Connectors and choose Add custom connector.</li><li>Name it RoomSketch and paste the server URL below.</li>
        <li>Connect, sign in to RoomSketch, and review the requested access.</li><li>Enable RoomSketch in a conversation and try the connection check below.</li></ol>
      <CopyBlock label="Remote MCP server URL" value={PUBLIC_MCP_ENDPOINT} />
      <p>Use automatic registration or the client’s published identity when offered. Workspace administrators may control connector availability.</p>
      <p className="mcp-small"><a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp" target="_blank" rel="noreferrer">Claude custom connector guide ↗</a></p>
    </> },
    { id: 'chatgpt', label: 'ChatGPT', content: <>
      <h3>Connect ChatGPT</h3>
      <ol className="mcp-setup-steps"><li>Enable Developer mode under Settings → Apps → Advanced settings, if available in your account or workspace.</li>
        <li>Create a custom MCP app or connector. Name it RoomSketch, paste the server URL, and choose OAuth.</li>
        <li>Sign in to RoomSketch and approve the requested permissions.</li><li>Select RoomSketch in a conversation and try the connection check below.</li></ol>
      <CopyBlock label="MCP server URL" value={PUBLIC_MCP_ENDPOINT} />
      <p>Menu names depend on your workspace. For a redirect mismatch, share the exact callback URI shown in app management with your RoomSketch deployment administrator.</p>
      <p className="mcp-small"><a href="https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt-beta" target="_blank" rel="noreferrer">ChatGPT developer mode guide ↗</a></p>
    </> },
  ]} />;
}

export function CliUsage() {
  return <>
    <p>After connecting, open your CLI assistant and describe the design in its conversation. Your assistant calls RoomSketch’s tools to create and save an editable project in the account you approved.</p>
    <h3>1. Start your assistant</h3>
    <p>For Codex, run the command below in a local terminal. If you connected RoomSketch while Codex was already running, start a fresh Codex session so it can discover the server.</p>
    <CopyBlock label="Terminal · Start Codex" value="codex" />
    <p>For Claude Code, run <code>claude</code> after completing its setup above. Paste the prompts below into the assistant’s conversation.</p>
    <h3>2. Check access to your projects</h3>
    <CopyBlock label="Inside your assistant · Check RoomSketch" value="Use the RoomSketch MCP server. Read its capabilities and list my projects. Report whether you can create and edit projects and whether I have a free project slot. Keep this check read-only." />
    <p>Confirm the returned project list matches your RoomSketch account. If the connection needs sign-in, finish browser approval and repeat the check.</p>
    <h3>3. Describe a design and review the proposal</h3>
    <CopyBlock label="Inside your assistant · First design" value={'Use the connected RoomSketch MCP server to create a new editable project named Warm Vintage Living Room. Design a 6 by 5 metre living room with antique-style wooden furniture, a sofa, a coffee table, a rug, and warm yellow lighting. Read capabilities and design guidance, search the catalog, and use an archetype if suitable. If my project allowance is full, let me choose an existing project before editing it. Report any unsupported items or approximations. Preview the proposed changes and show available images, layout checks, and a requirement checklist. Ask me to approve the proposal before applying it.'} />
    <p>Include room dimensions, furniture, materials, lighting, and anything you want to preserve. For an existing design, give the assistant its project link and save any browser edits before asking for changes.</p>
    <h3>4. Approve, save, and open the project</h3>
    <p>Once you have reviewed the proposal, send this follow-up in the same conversation.</p>
    <CopyBlock label="Inside your assistant · Save approved design" value="Apply the RoomSketch proposal I just approved using its preview token and revision. If the saved project has changed, read the latest revision and show an updated preview for approval. Verify the saved result and give me the project name and private RoomSketch editor link." />
    <p>Open the returned editor link or find the project in your RoomSketch dashboard using the same account. After an edit, save any browser draft before loading the latest revision. A preview becomes a saved design when the assistant successfully applies the changes.</p>
    <h3>Continue refining</h3>
    <CopyBlock label="Inside your assistant · Refine the saved project" value="Read the latest saved revision of the RoomSketch project we just created. Propose a warmer lighting scheme and a wooden sideboard while keeping the room dimensions and entrance clear. Search the catalog, report approximations, and preview the changes. Wait for my approval, then apply and verify the saved result." />
  </>;
}

const examples = [
  { id: 'gaming', label: 'Gaming room', title: 'Build a gaming room from a brief',
    description: 'Combine furniture, finishes and lighting in an editable room.',
    prompt: 'Use RoomSketch to design an 8 × 6 metre gaming room with RGB lighting, a gaming system, a leather rug and white textured tiles. First check my projects and available tools. Search the catalog and use the gaming-room archetype if available. Include desk and lounge zones and clear door access. List every requirement with its status. Show a preview and available render before saving. Wait for my approval to apply.',
    outcome: 'An editable proposal with a requirement checklist and layout checks.' },
  { id: 'office', label: 'Home office', title: 'Furnish a focused workspace',
    description: 'Plan around the room you already have.',
    prompt: 'Read my RoomSketch projects and let me choose my study. Inspect dimensions, doors and windows. Propose a desk, chair, storage and task lighting with clear circulation and chair pullback space. Use catalog dimensions and keep existing room geometry. Preview the layout and report clearance issues before asking me to apply it.',
    outcome: 'A furnished study proposal that accounts for existing openings.' },
  { id: 'cafe', label: 'Café & terrace', title: 'Plan seating indoors and out',
    description: 'Explore service, seating and an outdoor area together.',
    prompt: 'Help me plan a café with a terrace in RoomSketch. Let me choose a project first. Inspect the saved plan, then propose service and seating zones, warm lighting and a terrace with tables, shade and planters. Check the entrance and outdoor clearance. Show the requirement checklist and preview, and ask before saving.',
    outcome: 'Indoor and outdoor zones with placement constraints called out.' },
  { id: 'review', label: 'Review a layout', title: 'Check your saved design',
    description: 'Find issues and decide which ones to address.',
    prompt: 'Read my RoomSketch projects and let me select one. Inspect the saved scene and run available layout checks for collisions, blocked openings, circulation, bare surfaces and missing lighting. Group findings by severity and suggest fixes. Keep this review read-only.',
    outcome: 'A prioritized review with suggested changes.' },
  { id: 'export', label: 'Refine & export', title: 'Make a targeted change',
    description: 'Review an edit, then download the result.',
    prompt: 'Read the latest saved revision of my selected RoomSketch project. Help me choose a furniture item and move it 0.3 metres to the right using a relative move and position guard. Preview the change and wait for approval. After saving, verify the result. If export tools are available, ask which format I need, start the export and provide its download link when ready.',
    outcome: 'A checked revision with an optional export download.' },
];

export function UseCaseTabs() {
  return <GuideTabs label="Explore a design use case" tabs={examples.map(example => ({
    id: example.id, label: example.label, content: <article><h3>{example.title}</h3><p>{example.description}</p>
      <CopyBlock label="Copy prompt" value={example.prompt} />
      <p className="mcp-example-outcome"><strong>What to expect</strong> {example.outcome}</p></article>,
  }))} />;
}

export function ConnectionCheck() {
  return <><h3>Check your connection</h3><p>Start a new conversation, enable RoomSketch, and paste this prompt.</p>
    <CopyBlock label="Copy connection check" value="Use RoomSketch to list my projects and available capabilities. Let me choose a project before making changes." />
    <p>Your assistant should return your accessible projects or guide you through sign-in. Then choose a project and try a use case.</p></>;
}
