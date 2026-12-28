import { CHAT_MAX, ROLE_IDS, type RoomView, type RoleId } from '../shared/protocol'
import { append, el, select, button, modal, type Send } from './dom'
import { roles, avatar } from './art'
export const channels = { public: 'みんな', ghosts: 'おばけ', wolves: '人狼', private: '自分だけ' }

export function claim(v: RoomView, send: Send) {
  const role = select(
    '名乗る役',
    ROLE_IDS.map((id) => [id, roles[id][0]]),
  )
  const target = select('結果を伝える相手', [
    ['', '結果は言わない'],
    ...v.players.map((p): [string, string] => [p.id, p.name]),
  ])
  const result = select('結果', [
    ['no', '人狼ではない'],
    ['yes', '人狼'],
  ])
  const group = el('div', 'line', target, result)
  group.hidden = result.hidden = true
  role.onchange = () => {
    group.hidden = !['seer', 'medium'].includes(role.value)
  }
  target.onchange = () => {
    result.hidden = !target.value
  }
  const d = modal(
    '役を名乗る',
    el('p', '', 'みんなに伝える役を選んでね。'),
    role,
    group,
    button(
      'みんなに伝える',
      () => {
        send({
          type: 'claim',
          role: role.value as RoleId,
          ...(!group.hidden && target.value
            ? { result: { playerId: target.value, isWolf: result.value === 'yes' } }
            : {}),
        })
        d.close()
      },
      'primary',
    ),
  )
  d.className = 'claim'
}
export function composer(v: RoomView, send: Send) {
  const channel = select(
    '話す場所',
    v.chat.map((ch) => [ch, channels[ch]]),
  )
  const input = el('input')
  input.maxLength = CHAT_MAX
  input.placeholder = channels[v.chat[0]] + 'に話す'
  input.setAttribute('aria-label', 'メッセージ')
  const quick = el('div', 'chips')
  const fill = (text: string) => {
    input.value = text
    input.focus()
  }
  input.addEventListener('focus', () =>
    window.setTimeout(() => input.scrollIntoView({ block: 'nearest' }), 300),
  )
  channel.onchange = () => {
    input.placeholder = channel.selectedOptions[0].text + 'に話す'
  }
  function ask(phrase: string) {
    const d = modal(
      'だれのこと？',
      ...v.players
        .filter((p) => p.id !== v.you.id && p.alive)
        .map((p) =>
          button(p.name, () => {
            d.close()
            fill(p.name + phrase)
          }),
        ),
    )
    d.className = 'transient'
  }
  append(
    quick,
    button('〇〇があやしい', () => ask('があやしい')),
    button('〇〇を信じる', () => ask('を信じる')),
    button('どう思う？', () => fill('どう思う？')),
  )
  const form = el(
    'form',
    'compose',
    quick,
    el('div', 'line', v.chat.length > 1 ? channel : '', input, el('button', 'accent', '送る')),
  )
  form.onsubmit = (e) => {
    e.preventDefault()
    const ch = v.chat.find((c) => c === channel.value)
    if (ch && input.value.trim()) {
      send({ type: 'chat', channel: ch, text: input.value.trim() })
      input.value = ''
      input.focus()
    }
  }
  return form
}
export function updateLog(log: HTMLElement, v: RoomView) {
  const tail = log.scrollHeight - log.scrollTop - log.clientHeight < 45
  const old = new Map(Array.from(log.children).map((n) => [n.getAttribute('data-id'), n]))
  for (const item of v.log) {
    const id = String(item.id)
    const existing = old.get(id)
    if (
      existing?.lastElementChild?.lastElementChild?.textContent === item.text &&
      existing.classList.contains(item.channel)
    ) {
      old.delete(id)
      continue
    }
    const p = v.players.find((p) => p.id === item.from)
    const line = el('div', 'message ' + item.channel)
    line.dataset.id = id
    if (p) append(line, avatar(p))
    append(
      line,
      el(
        'div',
        '',
        el(
          'small',
          '',
          (p?.name ?? '村だより') +
            ' ・ ' +
            item.day +
            '日目' +
            (item.channel === 'public' ? '' : ' ／ ' + channels[item.channel]),
        ),
        el('div', '', item.text),
      ),
    )
    append(log, line)
  }
  old.forEach((n) => n.remove())
  if (tail) log.scrollTop = log.scrollHeight
}
