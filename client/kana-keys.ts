import { flicks, type Key } from './kana'

const FLICK_MIN = 14
const HOLD = 260

/** Index into a key's characters: centre, left, up, right, down, as on the phone's own keyboard. */
export function direction(dx: number, dy: number) {
  if (Math.hypot(dx, dy) < FLICK_MIN) return 0
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 1 : 3
  return dy < 0 ? 2 : 4
}

// The guide is a cross of three by three cells.
const CROSS = [-1, 2, -1, 1, 0, 3, -1, 4, -1]

function showGuide(guide: HTMLElement, button: HTMLElement, chars: string) {
  const key = button.getBoundingClientRect()
  guide.replaceChildren(
    ...CROSS.map((i) => {
      const cell = document.createElement('span')
      cell.textContent = (chars[i] ?? '').trim()
      cell.dataset.way = String(i)
      return cell
    }),
  )
  // Cells beside the edge of the screen shrink to the room there is.
  const room = (size: number, space: number) => Math.min(size, space - 2)
  const left = room(key.width, key.left)
  const right = room(key.width, window.innerWidth - key.right)
  const below = room(key.height, window.innerHeight - key.bottom)
  guide.style.gridTemplate = `${key.height}px ${key.height}px ${below}px / ${left}px ${key.width}px ${right}px`
  guide.style.left = key.left - left + 'px'
  guide.style.top = key.top - key.height + 'px'
  guide.hidden = false
}

type Held = { button: HTMLButtonElement; id: number; x: number; y: number; way: number; timer: number }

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
  const open = () => {
    if (!held) return
    if (guide.hidden) showGuide(guide, held.button, flicks[held.button.dataset.row!])
    for (const cell of guide.children)
      cell.classList.toggle('on', (cell as HTMLElement).dataset.way === String(held.way))
  }
  const commit = () => {
    if (!held) return
    const row = held.button.dataset.row!
    // A plain tap means the whole row; the guide or a flick means one character.
    const kana = guide.hidden ? '' : (flicks[row][held.way] ?? '').trim()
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
        timer: window.setTimeout(open, HOLD),
      }
    }
    button.onpointermove = (e) => {
      if (held?.id !== e.pointerId) return
      held.way = direction(e.clientX - held.x, e.clientY - held.y)
      if (held.way || !guide.hidden) open()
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
