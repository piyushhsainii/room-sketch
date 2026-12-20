import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import CollectionsPanel from '@/components/dashboard/CollectionsPanel'

test('each collection card links to its own project editor', () => {
    const projects = [{ id: 'studio', name: 'Studio' }, { id: 'villa', name: 'Garden villa' }]
    const html = renderToStaticMarkup(createElement(CollectionsPanel, { projects }))
    for (const { id, name } of projects) {
        const link = html.match(new RegExp(`<a [^>]*href="/projects/${id}"[^>]*>`))?.[0]
        expect(link).toContain(`aria-label="Open ${name}"`)
    }
    expect(html).not.toContain('href="/collections/')
})
