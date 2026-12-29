// Draws the icon in the sizes that Chrome needs. Run after changing `assets/icon.svg`.
import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const svg = await readFile('assets/icon.svg', 'utf8')
await mkdir('static/icons', { recursive: true })

const browser = await chromium.launch({ executablePath: process.env.MARKBLINK_CHROME || undefined })
const page = await browser.newPage()
for (const size of [16, 32, 48, 128]) {
  // The store wants space around the large icon. In the toolbar every pixel counts.
  const width = size === 128 ? 110 : size
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(
    `<style>
      body { margin: 0; height: 100vh; display: grid; place-items: center }
      svg { display: block; width: ${width}px }
    </style>${svg}`,
  )
  await page.screenshot({ path: `static/icons/${size}.png`, omitBackground: true })
}
await browser.close()
