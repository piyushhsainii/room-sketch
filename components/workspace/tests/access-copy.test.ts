import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PLANS } from '@/lib/plan'

jest.mock('@/lib/payment-gate', () => ({ paymentGateEnabled: () => mockGated }))
jest.mock('@/lib/flags', () => ({ get isWaitlistMode() { return mockWaitlist } }))
jest.mock('react', () => mockReact)
const mockReact = jest.requireActual('react')
let mockGated = false
let mockWaitlist = false

test.each([[true, true], [true, false], [false, true], [false, false]])(
    'landing answers match the payment gate (%s) and waitlist (%s)', (gated, waitlist) => {
        mockGated = gated
        mockWaitlist = waitlist
        jest.isolateModules(() => {
            const FAQ = jest.requireActual('@/components/landing/FAQ').default
            const html = renderToStaticMarkup(createElement(FAQ))
            expect(html.includes('When will RoomSketch be available?')).toBe(waitlist)
            expect(html.includes('unlimited projects')).toBe(!gated)
            expect(html.includes('Pro includes ' + PLANS.pro.projectLimit + ' projects')).toBe(gated)
            expect(html).not.toContain('Studio')
        })
    })
