import { useId, useState } from 'react'
import { grades, useVisualSettings, visualDefaults, type VisualSettings } from './hooks/useVisualSettings'
import { useSceneQuality, type QualityPreference } from './hooks/useSceneQuality'

export function QualityControl({hideLabel=false}:{hideLabel?:boolean}={}) {
    const [quality, setQuality, preference] = useSceneQuality()
    const [settings, save] = useVisualSettings()
    function update(patch: Partial<VisualSettings>) {
        try { save(patch); setError('') }
        catch { setError('Could not save preview settings on this device.') }
    }
    const [error, setError] = useState('')
    const [feedback, setFeedback] = useState('')
    const id = useId()
    return <div className="space-y-2 px-3 py-1 text-sm text-neutral-600">
        <label htmlFor={id} className={hideLabel ? "sr-only" : "block text-xs font-medium"}>Scene quality</label>
        <select id={id} aria-describedby={`${id}-description${error ? ` ${id}-error` : ''}`} value={preference}
            className="min-h-10 w-full rounded-xl border border-neutral-300 bg-white px-3 text-sm text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900"
            onChange={event => {
                try {
                    setQuality(event.target.value as QualityPreference)
                    setError('')
                    setFeedback(`${event.target.selectedOptions[0].text} quality saved for this device.`)
                }
                catch { setFeedback(''); setError('Unable to save this device preference. Try again.') }
            }}>
            <option value="auto">Auto · adapt to navigation speed</option>
            <option value="performance">Low · Performance</option>
            <option value="balanced">Medium · Balanced</option>
            <option value="high">High</option>
        </select>
        <p id={`${id}-description`} className="text-xs leading-5 text-neutral-500">{preference === 'auto' && `Auto is using ${quality} quality. `}{quality === 'performance' ? 'Faster preview with fewer details.' : quality === 'high' ? 'More detail; uses more device resources.' : 'A balance of detail and speed.'}</p>
        {quality !== 'performance' && <details>
            <summary className="cursor-pointer py-2 font-medium text-neutral-900">Lighting &amp; camera</summary>
            <div className="space-y-3 pb-2">
                <p className="text-xs leading-5">For the standard 3D view on this device. Switch to High for enhanced glass.</p>
                <label className="block">Color profile
                    <select value={settings.grade} className="mt-1 block w-full rounded-lg border border-neutral-300 bg-white p-2"
                        onChange={e => update({ grade: e.target.value as VisualSettings['grade'] })}>
                        {Object.keys(grades).map(name => <option key={name}>{name}</option>)}
                    </select>
                </label>
                {(['exposure','bloom'] as const).map(key => <label key={key} className="block">
                    <span className="flex justify-between capitalize">{key}<span className="tabular-nums">{settings[key].toFixed(2)}</span></span>
                    <input className="block w-full accent-neutral-800" type="range" min={key==='exposure'?.5:0}
                        max={key==='exposure'?2:.3} step=".01" value={settings[key]} onChange={e => update({[key]:e.target.valueAsNumber})} />
                </label>)}
                {([['autoExposure','Auto exposure'],['daylight','Window daylight'],['bounce','Daylight bounce (High)'],['ao','Ambient occlusion'],
                    ['mirrors','Live mirrors'],['probes','Interior reflections (WebGPU High)'],['glass','Enhanced glass'],['adaptive','Reduce effects in motion']] as const)
                    .map(([key, label]) => <label key={key} className="flex items-center justify-between gap-2 has-disabled:opacity-50">
                        {label}<input type="checkbox" className="size-4 accent-neutral-800" checked={settings[key]}
                            disabled={((key==='glass' || key==='probes') && quality!=='high') || (key==='bounce' && (quality!=='high' || !settings.daylight))} onChange={e=>update({[key]:e.target.checked})} />
                    </label>)}
                <button type="button" className="text-xs underline underline-offset-2" onClick={()=>update(visualDefaults)}>Reset lighting &amp; camera</button>
            </div>
        </details>}
        <p role="status" aria-live="polite" className={feedback ? "text-xs leading-5 text-neutral-600" : "sr-only"}>{feedback}</p>
        {error && <p id={`${id}-error`} role="alert" className="text-xs leading-5 text-red-800">{error}</p>}
    </div>
}
