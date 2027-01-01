import { cp, readFile, rm, writeFile } from 'node:fs/promises'
import { build, context } from 'esbuild'
import { bundledPackages, licenseList } from './licenses.mjs'
import { nameVersion } from './version.mjs'

const watch = process.argv.includes('--watch')
/** For the store. Everybody who builds it gets the same files, so nothing in them tells the time. */
const isRelease = process.argv.includes('--release')

/**
 * KaTeX's fonts stay separate files, so that a page loads only the ones it needs. A style sheet
 * that an extension adds to a page must name them with their full address.
 */
const katexFonts = {
  name: 'katex-fonts',
  setup({ onLoad }) {
    onLoad({ filter: /katex\.css$/ }, async ({ path }) => {
      const css = await readFile(path, 'utf8')
      const contents = css
        .replace(/,\s*url\([^)]*\.(?:woff|ttf)\) format\("\w+"\)/g, '')
        .replace(/url\(fonts\//g, 'url(chrome-extension://__MSG_@@extension_id__/fonts/')
      return { contents, loader: 'css' }
    })
  },
}

const options = {
  entryPoints: {
    background: 'src/background/background.ts',
    detect: 'src/detect/content.ts',
    viewer: 'src/view/viewer.ts',
    folder: 'src/folder/folder.ts',
    code: 'src/features/code/part.ts',
    math: 'src/features/math/part.ts',
    mermaid: 'src/features/diagram/mermaid.ts',
    'mermaid-common': 'src/features/diagram/mermaid-common.ts',
    plantuml: 'src/features/diagram/plantuml.ts',
    graphviz: 'src/features/diagram/graphviz.ts',
    popup: 'src/popup/popup.ts',
    welcome: 'src/welcome/welcome.ts',
  },
  outdir: 'dist',
  bundle: true,
  // Scripts that run in pages cannot be modules.
  format: 'iife',
  // Graphviz asks for `url` only outside a browser.
  external: ['chrome-extension:*', 'url'],
  plugins: [katexFonts],
  target: 'chrome123',
  // The icon in the sidebar becomes a part of the style sheet.
  loader: { '.svg': 'dataurl' },
  // Chrome refuses script files with some of the characters that libraries contain.
  charset: 'ascii',
  legalComments: 'none',
  metafile: true,
  logLevel: 'info',
}

await rm('dist', { recursive: true, force: true })
await cp('static', 'dist', { recursive: true })
if (!isRelease) {
  // Chrome keeps the old version until it is reloaded, so the number tells which one is running.
  const manifest = JSON.parse(await readFile('dist/manifest.json', 'utf8'))
  manifest.version = nameVersion(new Date())
  await writeFile('dist/manifest.json', JSON.stringify(manifest, null, 2))
}
await cp('node_modules/katex/dist/fonts', 'dist/fonts', {
  recursive: true,
  filter: (path) => !/\.(?:woff|ttf)$/.test(path),
})

if (watch) {
  await (await context(options)).watch()
} else {
  const { metafile } = await build({ ...options, minify: true })
  const packages = bundledPackages([metafile])
  await writeFile('dist/THIRD_PARTY_LICENSES.txt', `${await licenseList(packages)}\n`)
  await cp('LICENSE', 'dist/LICENSE.txt')
}
