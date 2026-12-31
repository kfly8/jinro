import { afterEach, expect, it, vi } from 'vitest'
import { installWay, watchInstall } from './install'

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'
const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15'
const android = 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36'

afterEach(() => vi.unstubAllGlobals())

it('explains the steps only on an iPhone or iPad, and nothing in the installed app', () => {
  expect(installWay(false, iphone, 5)).toBe('guide')
  expect(installWay(false, mac, 5)).toBe('guide')
  expect(installWay(false, mac, 0)).toBe('')
  expect(installWay(false, android, 5)).toBe('')
  expect(installWay(true, iphone, 5)).toBe('')
})

it('asks once per browser event and hides after the answer', async () => {
  const window = new EventTarget()
  vi.stubGlobal('window', window)
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('navigator', { userAgent: android, maxTouchPoints: 5 })
  const show = vi.fn()
  const install = watchInstall(show)
  expect(show).toHaveBeenLastCalledWith('')
  const offer = () => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: vi.fn(async () => {}),
    })
    window.dispatchEvent(event)
    return event
  }
  const first = offer()
  expect(first.defaultPrevented).toBe(true)
  expect(show).toHaveBeenLastCalledWith('prompt')
  await install()
  await install()
  expect(first.prompt).toHaveBeenCalledTimes(1)
  expect(show).toHaveBeenLastCalledWith('')
  offer()
  expect(show).toHaveBeenLastCalledWith('prompt')
  window.dispatchEvent(new Event('appinstalled'))
  expect(show).toHaveBeenLastCalledWith('')
})
