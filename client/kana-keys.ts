import { columns, type Key } from './kana'

function inside(e: PointerEvent, node: Element, margin: number) {
  const q = node.getBoundingClientRect()
  return (
    e.clientX >= q.left - margin &&
    e.clientX <= q.right + margin &&
    e.clientY >= q.top - margin &&
    e.clientY <= q.bottom + margin
  )
}

function showPopup(pop: HTMLElement, button: HTMLElement, groups: string[]) {
  const cells = groups.flatMap((group) =>
    [...group.padEnd(5)].reverse().map((char) => {
      const cell = document.createElement('span')
      cell.textContent = char.trim()
      return cell
    }),
  )
  pop.replaceChildren(...cells)
  pop.hidden = false
  const tray = pop.parentElement!.getBoundingClientRect()
  const key = button.getBoundingClientRect()
  pop.style.bottom = tray.bottom - key.top + 6 + 'px'
  pop.style.left =
    Math.max(4, Math.min(key.left - tray.left + key.width / 2 - 27, tray.width - pop.offsetWidth - 4)) + 'px'
}

function pick(pop: HTMLElement, e: PointerEvent) {
  let kana = ''
  for (const cell of pop.children) {
    const on = !!cell.textContent && inside(e, cell, 2)
    cell.classList.toggle('on', on)
    if (on) kana = cell.textContent!
  }
  return kana
}

export function bindKeys(tray: HTMLElement, press: (key: Key) => void) {
  const pop = tray.querySelector<HTMLElement>('.kana-popup')!
  let held: { button: HTMLButtonElement; id: number; y: number; timer: number } | undefined
  const release = () => {
    if (!held) return
    window.clearTimeout(held.timer)
    held.button.classList.remove('on')
    pop.hidden = true
    held = undefined
  }
  const buttons = tray.querySelectorAll<HTMLButtonElement>('.kana-keys button')
  for (const button of buttons) {
    const row = button.textContent as keyof typeof columns
    const open = () => {
      if (pop.hidden) showPopup(pop, button, columns[row])
    }
    button.onpointerdown = (e) => {
      if (e.button) return
      e.preventDefault()
      release()
      button.setPointerCapture(e.pointerId)
      button.classList.add('on')
      held = { button, id: e.pointerId, y: e.clientY, timer: window.setTimeout(open, 260) }
    }
    button.onpointermove = (e) => {
      if (held?.id !== e.pointerId) return
      if (held.y - e.clientY > 14) open()
      if (!pop.hidden) pick(pop, e)
    }
    button.onpointerup = (e) => {
      if (held?.id !== e.pointerId) return
      const kana = pop.hidden ? '' : pick(pop, e)
      release()
      if (kana) press({ row, kana })
      else if (inside(e, button, 6)) press({ row })
    }
    button.onpointercancel = button.onlostpointercapture = (e) => {
      if (held?.id === e.pointerId) release()
    }
    button.oncontextmenu = (e) => e.preventDefault()
    button.onclick = (e) => {
      if (!e.detail) press({ row })
    }
  }
  return release
}
