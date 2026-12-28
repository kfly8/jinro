import { encode } from 'uqr'
import { MIN_SEATS, MAX_SEATS, ROLE_IDS, type RoomView, type RoomSettings } from '../shared/protocol'
import { invite } from './connection'
import { append, ruby, button, el, select, modal, type Send } from './dom'
import { roleName, emblem, roles } from './art'
import { preset } from './settings'

function sharing(phrase: string) {
  const url = invite(location.origin, phrase)
  const qr = el('canvas')
  const { data, size } = encode(url, { border: 4 })
  qr.width = qr.height = size * 4
  const pen = qr.getContext('2d')!
  pen.fillStyle = '#153333'
  data.forEach((row, y) =>
    row.forEach((dot, x) => {
      if (dot) pen.fillRect(4 * x, 4 * y, 4, 4)
    }),
  )
  qr.setAttribute('aria-label', '部屋に入るQRコード')
  const copy = button('リンクをコピー', async () => {
    try {
      await navigator.clipboard.writeText(url)
      copy.textContent = 'コピーしました'
    } catch {
      const field = el('input')
      field.value = url
      modal('リンクをコピー', field)
      field.select()
    }
  })
  return el(
    'div',
    'invite',
    qr,
    el('div', '', el('small', '', ruby('合言葉', 'あいことば')), el('h2', '', phrase), copy),
  )
}
export function lobby(v: RoomView, send: Send) {
  const s = v.settings,
    host = v.you.isHost
  const change = (patch: Partial<RoomSettings>) => send({ type: 'settings', settings: { ...s, ...patch } })
  function count(label: string, value: number, min: number, max: number, update: (n: number) => void) {
    const step = (delta: number) => {
      const b = button(delta > 0 ? '＋' : '−', () => update(value + delta))
      b.setAttribute('aria-label', label + (delta > 0 ? 'を増やす' : 'を減らす'))
      b.disabled = delta > 0 ? value >= max : value <= min
      return b
    }
    return host ? el('div', 'step', step(-1), String(value), step(1)) : el('b', '', value + '人')
  }
  const box = el(
    'section',
    'paper',
    sharing(v.passphrase),
    el(
      'div',
      'row',
      el('h3', '', '村の人数'),
      count('人数', s.seats, MIN_SEATS, MAX_SEATS, (seats) => change({ seats, roles: preset(seats) })),
    ),
    el('p', 'note', '空いた席にはAIが入ります。'),
  )
  const details = el('details', 'settings', el('summary', '', '役の組み合わせと時間'))
  if (host)
    append(
      details,
      button('おすすめに戻す', () => change({ roles: preset(s.seats) })),
    )
  for (const id of ROLE_IDS) {
    if (!host && !s.roles[id]) continue
    append(
      details,
      el(
        'div',
        'row',
        el('div', 'line', emblem(id), roleName(id)),
        count(roles[id][0], s.roles[id], 0, s.seats, (n) => change({ roles: { ...s.roles, [id]: n } })),
      ),
    )
  }
  const length = select(
    '話し合い',
    [
      ['120', '2分'],
      ['180', '3分'],
      ['300', '5分'],
    ],
    String(s.daySeconds),
  )
  length.disabled = !host
  length.onchange = () => change({ daySeconds: Number(length.value) as RoomSettings['daySeconds'] })
  const check = el('input')
  check.type = 'checkbox'
  check.checked = s.firstNightSeer
  check.disabled = !host
  check.onchange = () => change({ firstNightSeer: check.checked })
  append(details, el('label', 'row', '話し合い', length), el('label', 'line', check, '最初の夜に占いあり'))
  append(box, details)
  for (const issue of v.settingsErrors) append(box, el('p', 'issue', issue))
  if (host) {
    const start = button('ゲームを始める', () => send({ type: 'start' }), 'primary')
    start.disabled = !!v.settingsErrors.length
    append(box, start)
  }
  return box
}
