import { flicks, type Key } from './kana'

const FLICK_MIN = 14
const HOLD = 260

/** Index into a key's characters: centre, left, up, right, down, as on the phone's own keyboard. */
export function direction(dx: number, dy: number) {
  if (Math.hypot(dx, dy) < FLICK_MIN) return 0
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 1 : 3
  return dy < 0 ? 2 : 4
}

// A held key shows a cross of three by three cells. A quick flick shows only its own character.
const CROSS = [-1, 2, -1, 1, 0, 3, -1, 4, -1]
const CELL = 46
const EDGE = 4

/** Puts the guide above the key, clear of the finger, and moves it in from the edges of the screen. */
function showGuide(guide: HTMLElement, button: HTMLElement, way: number, all: boolean) {
  const chars = flicks[button.dataset.row!]
  const cells = all ? CROSS : [way]
  const size = CELL * (all ? 3 : 1)
  guide.replaceChildren(
    ...cells.map((i) => {
      const cell = document.createElement('span')
      cell.textContent = (chars[i] ?? '').trim()
      cell.dataset.way = String(i)
      cell.classList.toggle('on', i === way)
      return cell
    }),
  )
  const key = button.getBoundingClientRect()
  const left = key.left + (key.width - size) / 2
  guide.style.gridTemplateColumns = `repeat(${all ? 3 : 1}, ${CELL}px)`
  guide.style.left = Math.max(EDGE, Math.min(left, window.innerWidth - size - EDGE)) + 'px'
  guide.style.top = Math.max(EDGE, key.top - size - 8) + 'px'
  guide.hidden = false
}

type Held = {
  button: HTMLButtonElement
  id: number
  x: number
  y: number
  way: number
  all: boolean
  timer: number
}

export function bindKeys(tray: HTMLElement, press: (key: Key) => void) {
  const guide = tray.querySelector<HTMLElement>('.kana-guide')!
  let held: Held | undefined
  const release = () => {
    if (!held) return
    window.clearTimeout(held.timer)
    held.button.classList.remove('on')
    guide.hidden = true
    held = undefined
  }
  const show = () => {
    if (!held) return
    if (held.all || held.way) showGuide(guide, held.button, held.way, held.all)
    else guide.hidden = true
  }
  const open = () => {
    if (!held) return
    held.all = true
    show()
  }
  const commit = () => {
    if (!held) return
    const row = held.button.dataset.row!
    // A plain tap means the whole row; the guide or a flick means one character.
    const kana = held.all || held.way ? (flicks[row][held.way] ?? '').trim() : ''
    release()
    press(kana ? { row, kana } : { row })
  }
  for (const button of tray.querySelectorAll<HTMLButtonElement>('.kana-keys [data-row]')) {
    button.onpointerdown = (e) => {
      if (e.button) return
      e.preventDefault()
      // Two thumbs overlap: the next key finishes the one still held.
      commit()
      button.setPointerCapture(e.pointerId)
      button.classList.add('on')
      held = {
        button,
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        way: 0,
        all: false,
        timer: window.setTimeout(open, HOLD),
      }
    }
    button.onpointermove = (e) => {
      if (held?.id !== e.pointerId) return
      const way = direction(e.clientX - held.x, e.clientY - held.y)
      if (way === held.way) return
      held.way = way
      show()
    }
    button.onpointerup = (e) => {
      if (held?.id === e.pointerId) commit()
    }
    button.onpointercancel = button.onlostpointercapture = (e) => {
      if (held?.id === e.pointerId) release()
    }
    button.oncontextmenu = (e) => e.preventDefault()
    button.onclick = (e) => {
      if (!e.detail) press({ row: button.dataset.row! })
    }
  }
  return release
}
