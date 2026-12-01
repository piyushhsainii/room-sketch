import { notFound } from 'next/navigation'
import { WorkspaceReviewCanvas } from '@/components/workspace/WorkspaceReviewCanvas'

export const dynamic = 'force-dynamic'

export default function WorkspaceReviewPage() {
    if (process.env.MCP_WEBGL_REVIEW !== 'true') notFound()
    return <WorkspaceReviewCanvas allowBenchmark={process.env.MCP_RENDER_BENCHMARK === 'true'} />
}
