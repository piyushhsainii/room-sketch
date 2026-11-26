import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { inter } from '@/app/fonts/inter';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { authorizeRequest } from '@/mcp/oauth';
import { resolveOAuthClient } from '@/mcp/oauth-clients';
import { OAUTH_API_PATH, OAUTH_AUTHORIZE_PATH, OAUTH_ISSUER, connectorOAuthEnabled } from '@/mcp/oauth-metadata';
import { BrandHeader } from '../brand-header';
import '../../docs/mcp/docs.css';

export const metadata = { title: 'Authorize an assistant', robots: { index: false, follow: false } };

export default async function AuthorizePage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const available = process.env.MCP_ENABLED === 'true' &&
    (await headers()).get('host') === new URL(OAUTH_ISSUER).host;
  const grant = available ? await authorizeRequest(await searchParams, resolveOAuthClient).catch(() => null) : null;
  let email: string | undefined;
  if (grant) {
    const { data: { user } } = await (await createServerSupabaseClient()).auth.getUser();
    if (!user) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(grant.input)) if (value) params.set(key, value);
      redirect(`/login?${new URLSearchParams({ redirectTo: `${OAUTH_AUTHORIZE_PATH}?${params}` })}`);
    }
    email = user.email;
  }

  return <div className={`mcp-docs ${inter.variable}`}>
    <BrandHeader label="Connections" />
    <main className="mcp-connect-wrap mcp-authorize-wrap">
      <section className="mcp-connect-card">
        <h1>{grant ? 'Allow access to RoomSketch?' : 'Unable to connect RoomSketch'}</h1>
        {grant ? <>
          {email && <p className="mcp-small">Signed in as {email}</p>}
          <p>{grant.client.client_name ?? 'Your assistant'} is requesting permission to {grant.scopes.includes('projects:write')
            ? 'read, create, and edit projects in your RoomSketch account.'
            : 'read projects in your RoomSketch account.'}</p>
          <p className="mcp-small">RoomSketch will return you to <strong>{new URL(grant.input.redirect_uri).hostname}</strong>.</p>
          <p className="mcp-small">{connectorOAuthEnabled() ? 'This connection can refresh access for up to 30 days.' : 'Access lasts 30 days.'} You can revoke it any time in Connections.</p>
          <form action={OAUTH_API_PATH + '/consent'} method="post" className="mcp-actions">
            {Object.entries(grant.input).map(([name, value]) =>
              value ? <input key={name} type="hidden" name={name} value={value} /> : null)}
            <button className="mcp-button mcp-button-dark" name="decision" value="allow">Allow and return to assistant</button>
            <button className="mcp-button" name="decision" value="deny">Cancel</button>
          </form>
        </> : <p>Start a new sign-in from your assistant to try again.</p>}
      </section>
    </main>
  </div>;
}
