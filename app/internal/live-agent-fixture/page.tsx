import { notFound } from 'next/navigation';
import { CheckpointFixtureViewer } from '@/components/live-agent/CheckpointFixtureViewer';

export const dynamic = 'force-dynamic';
export default async function FixturePage({ searchParams }: { searchParams: Promise<{ scene?: string }> }) {
  // Fixture geometry is never enabled in production, even if the internal flag is accidentally set.
  if (process.env.NODE_ENV === 'production' || process.env.LIVE_AGENT_FIXTURES !== 'true') notFound();
  const query = await searchParams;
  return <CheckpointFixtureViewer fortress={query.scene === 'fortress'} />;
}
