import { proposeMove, reviewFloor, type ReviewRequest } from './design-review'
import type { FloorPlanState } from './constants'

self.onmessage = (event: MessageEvent<{ fp: FloorPlanState; request: ReviewRequest; issue?: number }>) => {
    try {
        const { fp, request, issue } = event.data
        const review = reviewFloor(fp, request)
        const suggestion = issue === undefined ? undefined : proposeMove(fp, request, review, issue)
        self.postMessage({ review, suggestion })
    } catch (error) {
        self.postMessage({ error: error instanceof Error ? error.message : 'Review unavailable.' })
    }
}
