import 'katex/dist/katex.css'
import katex from 'katex'
import { providePart } from '../../parts'

providePart('math', (tex, displayMode) =>
  // `trust: false` keeps links, pictures and page styles out of formulas.
  katex.renderToString(tex, { displayMode, throwOnError: false, trust: false, strict: 'ignore' }),
)
