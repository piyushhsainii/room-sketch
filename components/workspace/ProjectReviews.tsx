import { SkeletonHandoff } from '@/components/ui/SkeletonHandoff'
import { useCallback, useEffect, useRef, useState } from 'react'
import { menuButton } from '../ui/editor-menu-theme'

import reviewStyles from './WorkspaceReviews.module.css'

const deliveryStatus: Record<string, string> = {
    delivered: 'Edit request sent. Review the preview in your subscribed ChatGPT conversation.',
    partial: 'Sent to some subscribed conversations.',
    unsubscribed: 'Comment saved. Connect a ChatGPT cloud conversation to receive future requests.',
    unavailable: 'Comment saved. Automatic delivery is unavailable on this deployment.',
    failed: 'Comment saved. Delivery failed. You can use Copy for AI in project reviews.',
}

function editRequestDeliveryMessage(status: unknown) {
    return typeof status === 'string' && Object.hasOwn(deliveryStatus, status) ? deliveryStatus[status] : 'Comment saved.'
}

export type ReviewPoint = { x: number; z: number }
export type ReviewPin = ReviewPoint & { id: string; floorId: string; body: string; draft?: boolean }
type Comment = { id: string; floor_id: string | null; author_name: string; body: string; resolved: boolean; created_at: string; anchor_x?: number | null; anchor_z?: number | null }

export function ProjectReviews({ projectId, token, floors, activeFloorId, anchor, onAnchorClear, onPins, focusedId, editPanel = false }: {
    projectId?: string; token?: string; floors: { id: string; label: string }[]; activeFloorId?: string
    anchor?: ReviewPoint & { floorId: string }; onAnchorClear?: () => void
    onPins?: (pins: ReviewPin[]) => void; focusedId?: string; editPanel?: boolean
}) {
    const [comments, setComments] = useState<Comment[]>([])
    const [body, setBody] = useState('')
    const [floorId, setFloorId] = useState(activeFloorId ?? '')
    const [canComment, setCanComment] = useState(false)
    const [canResolve, setCanResolve] = useState(false)
    const [loading, setLoading] = useState(true)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [chatUrl, setChatUrl] = useState('')
    const composer = useRef<HTMLTextAreaElement>(null)
    const [requestAi, setRequestAi] = useState(editPanel)
    const [delivery, setDelivery] = useState('')
    const [handoff, setHandoff] = useState<{ id: string; prompt: string; status: string } | null>(null)
    let conversation: URL | undefined
    try {
        const url = new URL(chatUrl.trim())
        if (url.protocol === 'https:' && !url.port && !url.username && !url.password &&
            ((url.hostname === 'chatgpt.com' && /^\/(?:g\/[^/]+\/)?c\/[^/]+\/?$/.test(url.pathname)) ||
             (url.hostname === 'claude.ai' && /^\/chat\/[^/]+\/?$/.test(url.pathname)))) conversation = url
    } catch { /* The conversation link is optional. */ }
    async function copyRequest(comment: Comment) {
        const prompt = `Use the RoomSketch MCP tool get_edit_request with project_id "${projectId}" and comment_id "${comment.id}". Read the current project and preview the requested change. Show me the preview and wait for my approval before saving.`
        setHandoff({ id: comment.id, prompt, status: '' })
        try {
            await navigator.clipboard.writeText(prompt)
            setHandoff(current => current?.id === comment.id ? { ...current, status: 'Copied. Paste and send it in your connected chat.' } : current)
        } catch {
            setHandoff(current => current?.id === comment.id ? { ...current, status: 'Select and copy the prompt below.' } : current)
        }
    }
    const query = new URLSearchParams(token ? { token } : { project_id: projectId ?? '' }).toString()
    const load = useCallback(async (signal?: AbortSignal) => {
        try {
            const response = await fetch('/api/workspace/reviews?' + query, { cache: 'no-store', signal })
            const data = await response.json()
            if (!response.ok) throw new Error(data.error ?? 'Unable to load reviews.')
            setComments(data.comments); setCanComment(data.canComment); setCanResolve(data.canResolve); setError('')
        } catch (error) {
            if (!signal?.aborted) setError(error instanceof Error ? error.message : 'Unable to load reviews.')
        } finally { if (!signal?.aborted) setLoading(false) }
    }, [query])
    useEffect(() => {
        const controller = new AbortController()
        setLoading(true)
        void load(controller.signal)
        return () => controller.abort()
    }, [load])
    useEffect(() => {
        onPins?.(comments.flatMap(comment => !comment.resolved && comment.floor_id &&
            typeof comment.anchor_x === 'number' && typeof comment.anchor_z === 'number'
            ? [{ id: comment.id, floorId: comment.floor_id, x: comment.anchor_x, z: comment.anchor_z, body: comment.body }]
            : []))
    }, [comments, onPins])
    useEffect(() => {
        if (focusedId) document.getElementById('workspace-comment-' + focusedId)?.scrollIntoView({ block: 'nearest' })
    }, [focusedId, comments])
    useEffect(() => {
        if (anchor && canComment) composer.current?.focus()
    }, [anchor, canComment])
    async function mutate(method: 'POST' | 'PATCH', data: object) {
        setBusy(true); setError(''); setDelivery('')
        try {
            const response = await fetch('/api/workspace/reviews', {
                method, headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ project_id: projectId, token, ...data }),
            })
            const result = await response.json()
            if (!response.ok) throw new Error(result.error ?? 'Unable to save review.')
            if (method === 'POST') {
                setBody('')
                onAnchorClear?.()
                setRequestAi(editPanel)
                if (result.delivery) setDelivery(editRequestDeliveryMessage(result.delivery))
            }
            await load()
        } catch (error) { setError(error instanceof Error ? error.message : 'Unable to save review.') }
        finally { setBusy(false) }
    }
    return <section aria-label={editPanel ? 'Edit requests and comments' : 'Project reviews'} className={`flex flex-col gap-3 text-sm ${editPanel ? reviewStyles.reviews : ''}`}>
        <div className="flex items-center justify-between"><h3 className="font-medium">{editPanel ? 'Project feedback' : 'Client reviews'}</h3>
            <button type="button" disabled={busy} onClick={() => void load()} className={menuButton}>Refresh</button></div>
        <SkeletonHandoff loading={loading} label="Loading reviews" className="space-y-2"><div className="ra-skeleton h-5 w-1/3" /><div className="ra-skeleton h-16 w-full" /><div className="ra-skeleton h-16 w-full" /></SkeletonHandoff>
        {error && <p role="alert" className="text-red-800">{error}</p>}
        {delivery && <p role="status">{delivery}</p>}
        {!loading && !error && comments.length === 0 && <p className="text-neutral-500">No comments yet.</p>}
        {canResolve && projectId && comments.length > 0 && <label className="block">Connected conversation link (optional)
            <input type="url" value={chatUrl} onChange={event => setChatUrl(event.target.value)}
                placeholder="Paste a ChatGPT or Claude conversation URL"
                className="mt-1 min-h-10 w-full rounded-lg border border-neutral-200 px-2" />
            {chatUrl.trim() && !conversation && <span className="text-xs text-neutral-600">Use a private conversation link from chatgpt.com or claude.ai.</span>}
        </label>}
        {comments.map(comment => <article key={comment.id} id={onPins ? 'workspace-comment-' + comment.id : undefined} data-focused={focusedId === comment.id}
            className={`space-y-2 rounded-xl border bg-white p-3 ${focusedId === comment.id ? 'border-blue-600' : 'border-neutral-200'}`}>
            <p className="font-medium">{comment.author_name} <span className="font-normal text-neutral-500">· {new Date(comment.created_at).toLocaleString()}</span></p>
            {comment.floor_id && <p className="text-xs text-neutral-500">{floors.find(floor => floor.id === comment.floor_id)?.label ?? 'Removed floor'}</p>}
            <p className="whitespace-pre-wrap break-words">{comment.body}</p>
            {canResolve && projectId && !comment.resolved && <button type="button" className={menuButton}
                onClick={() => void copyRequest(comment)}>Copy for AI</button>}
            {handoff?.id === comment.id && !comment.resolved && <div className="space-y-2">
                <p role="status">{handoff.status}</p>
                <textarea readOnly aria-label="AI edit prompt" value={handoff.prompt} onFocus={event => event.currentTarget.select()}
                    className="min-h-24 w-full rounded-lg border border-neutral-200 p-2" />
                {conversation && <a href={conversation.href} target="_blank" rel="noopener noreferrer" className={menuButton}>Open conversation</a>}
            </div>}
            {canResolve ? <button type="button" disabled={busy} className={menuButton + ' bg-neutral-100'}
                onClick={() => void mutate('PATCH', { id: comment.id, resolved: !comment.resolved })}>{comment.resolved ? 'Reopen' : 'Mark resolved'}</button>
                : comment.resolved && <p className="text-xs text-neutral-500">Resolved</p>}
        </article>)}
        {comments.length === 200 && <p className="text-xs text-neutral-500">Showing the latest 200 comments.</p>}
        {canComment && <form className={`space-y-2 ${editPanel ? 'order-first' : ''}`} onSubmit={event => { event.preventDefault(); void mutate('POST', {
            body, floor_id: anchor?.floorId ?? (floorId || null), request_ai: canResolve && requestAi,
            ...(anchor && { anchor: { x: anchor.x, z: anchor.z } }),
        }) }}>
            {anchor ? <p className="flex items-center justify-between">
                <span>Pin on {floors.find(floor => floor.id === anchor.floorId)?.label ?? 'this floor'}</span>
                <button type="button" onClick={onAnchorClear} className={menuButton}>Remove pin</button>
            </p> : <label className="block">Comment on
                <select value={floorId} onChange={event => setFloorId(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-neutral-200 px-2">
                    <option value="">Whole project</option>{floors.map(floor => <option key={floor.id} value={floor.id}>{floor.label}</option>)}
                </select>
            </label>}
            <label className="block">{requestAi ? 'What would you like to change?' : 'Comment'}<textarea ref={composer} value={body} required maxLength={2000} onChange={event => setBody(event.target.value)}
                onKeyDown={event => {
                    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
                    event.preventDefault()
                    if (!busy && body.trim()) event.currentTarget.form?.requestSubmit()
                }}
                className="mt-1 min-h-24 w-full rounded-lg border border-neutral-200 p-2" /></label>
            {canResolve && <label className="flex items-center gap-2">
                <input type="checkbox" checked={requestAi} onChange={event => setRequestAi(event.target.checked)} /> Request an AI preview in ChatGPT
            </label>}
            {editPanel && projectId && <details className="border-t border-neutral-200 py-2 text-xs text-neutral-600">
                <summary className="cursor-pointer py-2">Connect a ChatGPT conversation</summary>
                <label>Paste this once in an eligible ChatGPT cloud chat with RoomSketch connected.
                    <textarea readOnly onFocus={event => event.currentTarget.select()}
                        value={`Subscribe to RoomSketch event roomsketch.ai_edit_requested for project ${projectId}. For each event, use get_edit_request, preview the change, and wait for my explicit approval before applying it.`}
                        className="mt-2 min-h-24 w-full border border-neutral-200 p-2" />
                </label>
            </details>}
            <button type="submit" disabled={busy || !body.trim()} aria-busy={busy} className={menuButton + ' bg-neutral-900 text-white'}>
                {busy ? 'Saving…' : requestAi ? 'Request AI preview' : 'Post comment'}
            </button>
        </form>}
        {!canComment && !loading && !error && <a className="underline underline-offset-2" href={'/login?' + new URLSearchParams({ redirectTo: typeof window !== 'undefined' ? window.location.pathname : '/dashboard' })}>Sign in to leave a comment</a>}
    </section>
}
