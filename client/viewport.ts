// A keyboard is taller than this, and a browser's own bars are shorter.
const KEYBOARD_MIN = 120

export interface Screen {
  width: number
  /** Height the player can see now. */
  visible: number
  /** Height of the page when nothing covers it. */
  page: number
  /** A mouse means a window that can be made smaller, not a keyboard on the screen. */
  touch: boolean
  /** Pinch zoom also shrinks what is visible. */
  scale: number
  field: 'draft' | 'other' | 'none'
}

/**
 * Tells whether the keyboard leaves little room for the talk. iOS shrinks `innerHeight` and pans the
 * page, and Android shrinks the page itself, so neither `innerHeight` nor `offsetTop` can tell. The
 * height last seen without a text field in focus can.
 */
export function keyboardWatch() {
  let full = 0
  let turned = 0
  return ({ width, visible, page, touch, scale, field }: Screen): boolean => {
    const height = visible * scale
    // A turned phone has another height, and only the page can tell it while the keyboard is up.
    if (field === 'none' || width !== turned) full = height
    turned = width
    return touch && field === 'draft' && scale < 1.05 && Math.max(full, page) - height > KEYBOARD_MIN
  }
}

function field(): Screen['field'] {
  const active = document.activeElement
  if (active?.id === 'draft') return 'draft'
  return active?.matches('input, textarea, select') ? 'other' : 'none'
}

const keyboards = { kana: false, system: false }

export function setTyping(source: keyof typeof keyboards, open: boolean) {
  keyboards[source] = open
  document.body.classList.toggle('typing', keyboards.kana || keyboards.system)
  document.body.classList.toggle('kana-open', keyboards.kana)
}

/** Keeps `--keyboard`, `--visible` and `body.typing` in step with the on-screen keyboard. */
export function watchKeyboard() {
  const viewport = window.visualViewport
  if (!viewport) return
  const covered = keyboardWatch()
  const adjust = () => {
    const root = document.documentElement
    const typing = covered({
      width: root.clientWidth,
      visible: viewport.height,
      page: root.clientHeight,
      touch: window.matchMedia('(pointer: coarse)').matches,
      scale: viewport.scale,
      field: field(),
    })
    const below = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
    root.style.setProperty('--keyboard', below + 'px')
    root.style.setProperty('--visible', viewport.height + 'px')
    setTyping('system', typing)
    // iOS pans the page to the field before the page has made room for the keyboard.
    if (typing && document.body.dataset.phase === 'day' && window.scrollY) window.scrollTo(0, 0)
  }
  adjust()
  viewport.addEventListener('resize', adjust)
  viewport.addEventListener('scroll', adjust)
  // 「送る」 takes the focus for a moment, and moving the buttons then would lose the tap.
  document.addEventListener('focusout', () => window.setTimeout(adjust, 300))
}
