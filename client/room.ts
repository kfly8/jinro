import type { RoomView } from '../shared/protocol'
import { phases } from '../components/fixtures'
import { annotate, append, button, el, get, modal, type Send } from './dom'
import { remaining } from './connection'
import { lobby } from './lobby'
import { actions, ending, instruction, reveal, roster, votes } from './play'
import { composer, updateLog } from './discussion'

export function room(title: (s: string) => void, send: Send) {
  const stage = get('stage')
  const area = el('div', 'play')
  const log = el('section', 'log')
  log.setAttribute('role', 'log')
  log.setAttribute('aria-live', 'polite')
  log.setAttribute('aria-label', '村の記録')
  log.tabIndex = 0
  const content = el('div', 'content')
  const discussion = el('div', 'discussion', log)
  const side = el('div', 'side')
  const intro = el('div', 'intro')
  const footer = el('footer')
  const controls = el('div', 'controls')
  append(area, content, discussion, controls)
  append(stage, intro, area, side, footer)
  // Keep the chat input mounted across snapshots so that IME composition survives.
  let previous: RoomView | undefined
  let timer: number | undefined
  return (v: RoomView) => {
    const phase = v.phase
    const changed = phase !== previous?.phase || v.day !== previous.day
    if (changed || previous?.you.role !== v.you.role || previous?.you.alive !== v.you.alive) {
      document
        .querySelectorAll<HTMLDialogElement>('dialog.secret,dialog.claim,dialog.transient')
        .forEach((d) => d.close())
      document.body.dataset.phase = phase
      document.body.dataset.light =
        phase === 'role' || phase === 'night'
          ? 'night'
          : phase === 'morning'
            ? 'morning'
            : ['vote', 'runoff', 'hunter', 'verdict'].includes(phase)
              ? 'dusk'
              : 'day'
      title((v.day ? v.day + '日目　' : '') + phases[phase])
      window.scrollTo(0, 0)
    }
    const received = performance.now()
    const update = () => {
      get('clock').textContent = remaining(v, performance.now() - received)
    }
    window.clearInterval(timer)
    update()
    if (v.endsAt !== null) timer = window.setInterval(update, 500)
    const focus = document.activeElement
    const buttons = () => Array.from(stage.querySelectorAll('button,select,input,summary'))
    const index = buttons().findIndex((x) => x === focus)
    const role = v.you.role
    intro.replaceChildren(el('strong', '', annotate(instruction(v))))
    if (role && !['role', 'ended'].includes(phase))
      append(
        intro,
        button('自分の役', () => reveal(role)),
      )
    if (v.ai === 'resting') append(intro, el('small', '', 'AIはお休み中'))
    side.replaceChildren(roster(v, send))
    if (phase === 'lobby') {
      const expanded = content.querySelector('details')?.open
      content.replaceChildren(lobby(v, send))
      if (expanded) content.querySelector('details')!.open = true
    } else if (
      changed ||
      previous?.result !== v.result ||
      JSON.stringify(previous?.lastVote) !== JSON.stringify(v.lastVote)
    ) {
      content.replaceChildren()
      if (phase === 'ended') append(content, ending(v, send))
      if (phase === 'verdict' || phase === 'runoff' || phase === 'ended') append(content, votes(v))
    }
    controls.replaceChildren(actions(v, send))
    if (!v.prompts.some((p) => p.type === 'claim'))
      document.querySelector<HTMLDialogElement>('dialog.claim')?.close()
    if (changed || previous?.chat.join() !== v.chat.join()) {
      document.querySelector<HTMLDialogElement>('dialog.transient')?.close()
      discussion.querySelector('form')?.remove()
      if (v.chat.length) append(discussion, composer(v, send))
    }
    discussion.hidden = !v.log.length && !v.chat.length
    updateLog(log, v)
    if (changed) log.scrollTop = log.scrollHeight
    footer.replaceChildren(
      button('部屋を出る', () => {
        const d = modal(
          '部屋を出ますか？',
          button('部屋を出る', () => {
            d.close()
            send({ type: 'leave' })
          }),
        )
      }),
    )
    if (!changed && index >= 0 && !focus?.isConnected)
      (buttons()[index] as HTMLElement | undefined)?.focus({ preventScroll: true })
    previous = v
  }
}
