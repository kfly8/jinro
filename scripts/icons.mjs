import { readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const svg = await readFile('public/favicon.svg', 'utf8')
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  for (const [name, size, inset] of [
    ['icon-192', 192, 6],
    ['icon-512', 512, 6],
    ['icon-maskable', 512, 0],
    ['apple-touch-icon', 180, 0],
  ]) {
    const width = 100 - 2 * inset
    const source = svg.replace('0 0 100 100', `${inset} ${inset} ${width} ${width}`)
    await page.setViewportSize({ width: size, height: size })
    await page.setContent('<style>body{margin:0}svg{display:block}</style>' + source)
    await page.screenshot({ path: `public/${name}.png` })
  }
} finally {
  await browser.close()
}
