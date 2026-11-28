export const REVIEW_VIEWS = ['cutaway', 'exterior', 'eye_level'] as const
export type ReviewView = typeof REVIEW_VIEWS[number]
