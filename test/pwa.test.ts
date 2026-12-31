import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
const renderer = readFileSync('renderer.tsx', 'utf8')

it('installs from home in either orientation', () => {
  expect(manifest).toMatchObject({
    id: '/',
    start_url: '/',
    scope: '/',
    lang: 'ja',
    name: '人狼 ｜ 霧と鐘の村',
    short_name: '人狼',
    description: expect.stringMatching(/[ぁ-ん]/),
    display: 'standalone',
  })
  expect(manifest).not.toHaveProperty('orientation')
  expect(renderer).toContain('rel="manifest" href="/manifest.webmanifest"')
  expect(renderer).toContain('rel="apple-touch-icon" href="/apple-touch-icon.png"')
})

function checkPng(src: string, size: number) {
  const png = readFileSync('public' + src)
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  expect([png.readUInt32BE(16), png.readUInt32BE(20)], src).toEqual([size, size])
}

it('ships each PNG at its declared size', () => {
  expect(manifest.icons).toHaveLength(3)
  for (const [size, purpose] of [
    [192, 'any'],
    [512, 'any'],
    [512, 'maskable'],
  ] as const) {
    const icon = manifest.icons.find(
      (i: { sizes: string; purpose: string }) => i.sizes === `${size}x${size}` && i.purpose === purpose,
    )
    expect(icon.type).toBe('image/png')
    checkPng(icon.src, size)
  }
  checkPng('/apple-touch-icon.png', 180)
})

it('uses the night sky at launch and the unanimated sky target for every light', () => {
  const css = readFileSync('public/tokens.css', 'utf8')
  const night = css.match(/:root\s*\{[^}]*--sky-target: (#[\da-f]{6});/)![1]
  expect(manifest.background_color).toBe(night)
  expect(manifest.theme_color).toBe(night)
  expect(renderer).toContain(`name="theme-color" content="${night}"`)
  expect(css).toContain('--sky: var(--sky-target)')
  for (const light of ['day', 'morning', 'dusk']) {
    expect(css.split(`body[data-light='${light}']`)[1].split('}')[0]).toMatch(/--sky-target: #[\da-f]{6};/)
  }
  expect(readFileSync('components/village.tsx', 'utf8')).toContain("getPropertyValue('--sky-target')")
})

// Checked on an iOS 26 simulator: a lower box, or the grain above it, brings back the haze.
it('gives the iPhone app an opaque top edge that nothing fixed covers', () => {
  const css = readFileSync('public/styles.css', 'utf8')
  const start = css.indexOf('@supports (-webkit-touch-callout: none)')
  const app = css.slice(start, css.indexOf('.scene :is(', start))
  const height = Number(app.match(/\.sky-edge \{[^}]*position: fixed;[^}]*height: (\d+)px;/)![1])
  expect(height).toBeGreaterThan(10)
  expect(app).toContain('background-color: var(--sky-target)')
  expect(app).toMatch(new RegExp(`body:after \\{\\s*top: ${height}px;`))
  expect(css.indexOf('mix-blend-mode: multiply')).toBeLessThan(start)
  expect(css.slice(start + app.length)).not.toMatch(/body:after/)
  expect(readFileSync('pages.tsx', 'utf8')).toContain('className="sky-edge"')
})

function dispatch(fetch: typeof globalThis.fetch, mode = 'navigate', path = '/r?room=1') {
  const self = new EventTarget()
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, fetch, Response, URL })
  const request = { mode, url: 'https://example.org' + path }
  const respondWith = vi.fn<(response: Promise<Response>) => void>()
  self.dispatchEvent(Object.assign(new Event('fetch'), { request, respondWith }))
  return respondWith.mock.calls[0]?.[0]
}

it('passes through even HTTP errors without replacing the page', async () => {
  for (const status of [200, 500]) {
    const response = new Response('network', { status })
    const fetch = vi.fn().mockResolvedValue(response)
    expect(await dispatch(fetch)).toBe(response)
    expect(fetch).toHaveBeenCalledWith({ mode: 'navigate', url: 'https://example.org/r?room=1' })
  }
})

it('offers a retry at the same address only on network failure', async () => {
  const response = await dispatch(vi.fn().mockRejectedValue(new TypeError()))
  expect(response.status).toBe(503)
  expect(response.headers.get('Content-Type')).toContain('text/html')
  const html = await response.text()
  expect(html).toContain('location.reload()')
  expect(html).toContain('<a href="">もう一度</a>')
})

it('leaves API calls, sockets and assets alone', () => {
  const fetch = vi.fn()
  for (const [mode, path] of [
    ['navigate', '/api/passphrase'],
    ['cors', '/api/rooms'],
    ['websocket', '/api/socket'],
    ['no-cors', '/styles.css'],
    ['cors', '/app.js'],
  ]) {
    expect(dispatch(fetch, mode, path)).toBeUndefined()
  }
  expect(fetch).not.toHaveBeenCalled()
})
