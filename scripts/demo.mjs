// Makes the demo, a web page that runs the viewer without the extension. Build the extension first.
import { cp, mkdir, rm } from 'node:fs/promises'
import { build } from 'esbuild'

await rm('site', { recursive: true, force: true })
await mkdir('site')
await Promise.all([
  ...['index.html', 'document.html'].map((name) => cp(`demo/${name}`, `site/${name}`)),
  ...['code.js', 'mermaid.js', 'mermaid-common.js', 'LICENSE.txt', 'THIRD_PARTY_LICENSES.txt'].map(
    (name) => cp(`dist/${name}`, `site/${name}`),
  ),
  cp('assets/icon.svg', 'site/icon.svg'),
  cp('store/images/promo-social.png', 'site/social.png'),
])
const options = {
  outdir: 'site',
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'chrome123',
  loader: { '.svg': 'dataurl' },
  legalComments: 'none',
  logLevel: 'info',
}
await build({ ...options, entryPoints: { page: 'demo/page.ts' } })
await build({
  ...options,
  entryPoints: { document: 'demo/document.ts' },
  // The viewer takes the page for a local Markdown file, which `demo/chrome.ts` describes.
  define: { 'document.contentType': '"text/markdown"', location: 'demoLocation' },
})
