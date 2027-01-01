import mermaid from 'mermaid/slim'
import { provideMermaid } from './mermaid-part'

/**
 * The kinds that most documents use. This is less than half of the library, and Chrome takes half as
 * long to read it. The packages come with `mermaid`, always in the version that fits.
 */
const ready = mermaid.registerPlugins([
  { id: 'flowchart', loader: () => import('@mermaid-js/diagram-flowchart') },
  { id: 'sequence', loader: () => import('@mermaid-js/diagram-sequence') },
  { id: 'class', loader: () => import('@mermaid-js/diagram-class') },
  { id: 'state', loader: () => import('@mermaid-js/diagram-state') },
  { id: 'er', loader: () => import('@mermaid-js/diagram-er') },
  { id: 'gantt', loader: () => import('@mermaid-js/diagram-gantt') },
  { id: 'pie', loader: () => import('@mermaid-js/diagram-pie') },
  { id: 'gitGraph', loader: () => import('@mermaid-js/diagram-gitgraph') },
  { id: 'mindmap', loader: () => import('@mermaid-js/diagram-mindmap') },
])

provideMermaid('mermaid-common', mermaid, ready)
