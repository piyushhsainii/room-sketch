import { useId, useState } from 'react'
import { useSceneQuality, type SceneQuality } from './hooks/useSceneQuality'

export function QualityControl({hideLabel=false}:{hideLabel?:boolean}={}) {
    const [quality, setQuality] = useSceneQuality()
    const [error, setError] = useState('')
    const [feedback, setFeedback] = useState('')
    const id = useId()
    return <div className="space-y-2 px-3 py-1 text-sm text-neutral-600">
        <label htmlFor={id} className={hideLabel ? "sr-only" : "block text-xs font-medium"}>Scene quality</label>
        <select id={id} aria-describedby={`${id}-description${error ? ` ${id}-error` : ''}`} value={quality}
            className="min-h-10 w-full rounded-xl border border-neutral-300 bg-white px-3 text-sm text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900"
            onChange={event => {
                try {
                    setQuality(event.target.value as SceneQuality)
                    setError('')
                    setFeedback(`${event.target.selectedOptions[0].text} quality saved for this device.`)
                }
                catch { setFeedback(''); setError('Unable to save this device preference. Try again.') }
            }}>
            <option value="performance">Low · Performance</option>
            <option value="balanced">Medium · Balanced</option>
            <option value="high">High</option>
        </select>
        <p id={`${id}-description`} className="text-xs leading-5 text-neutral-500">{quality === 'performance' ? 'Faster preview with fewer details.' : quality === 'high' ? 'More detail; uses more device resources.' : 'A balance of detail and speed.'}</p>
        <p role="status" aria-live="polite" className={feedback ? "text-xs leading-5 text-neutral-600" : "sr-only"}>{feedback}</p>
        {error && <p id={`${id}-error`} role="alert" className="text-xs leading-5 text-red-800">{error}</p>}
    </div>
}
