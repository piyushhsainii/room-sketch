import { qualityController } from '../lib/quality-controller'

test('two slow windows wait for a stationary unlocked frame and enter cooldown', () => {
    const sample = qualityController()
    for (let t = 40; t <= 4000; t += 40) {
        expect(sample(t, true, 'high', 20, true)).toBeUndefined()
    }
    expect(sample(4010, false, 'high', 20, true)).toBeUndefined()
    expect(sample(4020, false, 'high', 20, false)).toBe('balanced')
    for (let t = 4060; t <= 8060; t += 40) sample(t, true, 'balanced', 20, false)
    expect(sample(8070, false, 'balanced', 20, false)).toBeUndefined()
})

test('five fast windows permit one upgrade and idle frames do not count', () => {
    const sample = qualityController()
    for (let t = 10; t <= 20000; t += 10) {
        expect(sample(t, t > 10000, 'performance', 20, false)).toBeUndefined()
    }
    expect(sample(20010, false, 'performance', 20, false)).toBe('balanced')
})

test('multistorey target accepts a sustained 30ms interval', () => {
    const sample = qualityController()
    for (let t = 30; t <= 12000; t += 30) sample(t, true, 'balanced', 33.3, false)
    expect(sample(12030, false, 'balanced', 33.3, false)).toBeUndefined()
})
