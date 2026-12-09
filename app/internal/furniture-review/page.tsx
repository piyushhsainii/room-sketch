import { notFound } from 'next/navigation'
import { FurnitureReviewCanvas } from '@/components/workspace/FurnitureReviewCanvas'

export const dynamic = 'force-dynamic'

export default function FurnitureReviewPage() {
    if (process.env.MCP_WEBGL_REVIEW !== 'true') notFound()
    return <FurnitureReviewCanvas />
}
