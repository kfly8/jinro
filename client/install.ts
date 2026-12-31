// Chromium only, and missing from the DOM types.
interface InstallPrompt extends Event {
  prompt(): Promise<unknown>
}
/** `prompt` opens the browser's own question. iPhone and iPad have none, so `guide` explains the steps. */
export type InstallWay = '' | 'prompt' | 'guide'

export function installWay(standalone: boolean, userAgent: string, touchPoints: number): InstallWay {
  if (standalone) return ''
  // An iPad calls itself a Mac, but no Mac has a touch screen.
  const apple = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)
  return apple ? 'guide' : ''
}

export function watchInstall(show: (way: InstallWay) => void) {
  const standalone =
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  let question: InstallPrompt | undefined
  show(installWay(standalone, navigator.userAgent, navigator.maxTouchPoints))
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    question = event as InstallPrompt
    show('prompt')
  })
  window.addEventListener('appinstalled', () => show(''))
  return async () => {
    const asked = question
    if (!asked) return
    // Each event can ask only once. Chromium sends a new one if the answer was no.
    question = undefined
    show('')
    await asked.prompt()
  }
}
