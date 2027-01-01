import './paper'
import { renderToString } from '@plantuml/core'
import { serve } from './worker'

Object.assign(globalThis, {
  // For what is not here, such as its themes, it would load a script. This makes it go on without.
  PLANTUML_STDLIB_LOADER: (_file: string, done: () => void) => done(),
})

serve(
  ({ source, isDark }) =>
    new Promise((resolve, reject) =>
      renderToString(source.trim().split('\n'), resolve, reject, { dark: isDark }),
    ),
)
