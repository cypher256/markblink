import '@plantuml/core/viz-global.js'
import { serve } from './worker'

const viz = globalThis.Viz.instance()

/** What has no color of its own has that of the text around it, in every theme. */
serve(async ({ source }) =>
  (await viz)
    .renderString(source, { format: 'svg', graphAttributes: { bgcolor: 'transparent' } })
    .replace(/\b(stroke|fill)="black"/g, '$1="currentColor"')
    .replace('<svg ', '<svg fill="currentColor" '),
)
