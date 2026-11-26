import Link from 'next/link';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { inter } from '@/app/fonts/inter';
import { BrandHeader } from './brand-header';
import { CliConnectionGuide, ConnectionGuide } from './connection-guide';
import { TokenManager } from './token-manager';
import '../docs/mcp/docs.css';

export const metadata = { title: 'Connections', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function McpPage() {
  const enabled = process.env.MCP_ENABLED === 'true';
  const user = enabled ? (await (await createServerSupabaseClient()).auth.getUser()).data.user : null;
  return <div className={`mcp-docs ${inter.variable}`}>
    <BrandHeader label="Connections"><nav aria-label="Main navigation">
      <Link href="/dashboard">Your projects</Link><Link className="mcp-button" href="/docs/mcp">MCP guide</Link>
    </nav></BrandHeader>
    <main className="mcp-connect-wrap">
      <section className="mcp-connect-hero">
        <h1>Connect RoomSketch to your assistant</h1>
        <p className="mcp-lead">Start in Codex or Claude Code. Sign in to RoomSketch in your browser, approve access, and return to your assistant.</p>
      </section>
      {enabled ? <>
        <ConnectionGuide />
        <details className="mcp-connect-card mcp-cli-card">
          <summary>Connect with a terminal command</summary>
          <CliConnectionGuide />
        </details>
        <section className="mcp-connect-card" aria-label="Manage connections">
          {user ? <TokenManager /> : <><h2>Manage your connections</h2>
            <p>Sign in to see which assistants have access, revoke a connection, or create an access token.</p>
            <Link className="mcp-button mcp-button-dark" href="/login?redirectTo=%2Fmcp">Sign in to manage access</Link>
          </>}
        </section>
      </> : <div className="mcp-connect-card"><p>MCP connections are currently disabled on this deployment.</p></div>}
    </main>
  </div>;
}
