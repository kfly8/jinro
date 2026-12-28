import { ROLE_IDS, type JoinResponse, type RoleId, type Phase } from '../shared/protocol'
import { fixture, phases } from '../components/fixtures'
import { connect, key } from './connection'
import { append, el, get, select, error, modal, ruby, type Send } from './dom'

import { catalogue, roles } from './art'
import { room } from './room'

export function reading(value?: boolean) {
  let enabled = value ?? true
  try {
    if (value === undefined) enabled = localStorage.getItem('jinro-ruby') !== 'off'
    else localStorage.setItem('jinro-ruby', value ? 'on' : 'off')
  } catch {
    /* Reading aids work without persistent storage. */
  }
  document.documentElement.classList.toggle('plain', !enabled)
  return enabled
}
export function guide() {
  modal(
    '遊び方',
    el('p', '', '4〜12人で遊べます。ひとりでも、空いた席にAIが入ります。'),
    el('h3', '', '夜と朝'),
    el(
      'p',
      '',
      '自分の役をこっそり見よう。最初の夜はだれもおそわれません。朝になると、村を去った人がわかります。',
    ),
    el('h3', '', '昼と夕方'),
    el(
      'p',
      '',
      'みんなで話し合って、あやしい人に',
      ruby('投票', 'とうひょう'),
      '。いちばん票が多い人を',
      ruby('追放', 'ついほう'),
      'します。同じ票数ならもう一度。次も同じなら追放はありません。時間切れの票は自動で決まります。',
    ),
    el(
      'p',
      '',
      '人狼がいなくなると村の勝ち。人狼がほかの人（妖狐をのぞく）と同じ数以上になると人狼の勝ち。おばけになっても仲間といっしょに勝てます。',
    ),
    el('h2', '', '役の図鑑'),
    ...catalogue(),
  )
}
function preview(show: ReturnType<typeof room>) {
  const q = new URLSearchParams(location.search)
  const phase = select('場面', Object.entries(phases))
  if (Object.hasOwn(phases, q.get('phase') ?? '')) phase.value = q.get('phase')!
  const role = select(
    '役',
    ROLE_IDS.map((id) => [id, roles[id][0]]),
  )
  role.value = ROLE_IDS.find((id) => id === q.get('role')) ?? (phase.value === 'hunter' ? 'hunter' : 'seer')
  const ghost = el('input')
  ghost.type = 'checkbox'
  ghost.checked = q.has('ghost')
  const state = select('通信', [
    ['', '通常'],
    ['offline', '再接続'],
    ['error', 'エラー'],
  ])
  let current = phase.value
  const change = () => {
    if (phase.value !== current && phase.value === 'hunter') role.value = 'hunter'
    current = phase.value
    get('error').replaceChildren()
    get('status').textContent = state.value === 'offline' ? 'つなぎ直しています…' : ''
    if (state.value === 'error') error('部屋が見つかりませんでした。')
    show(fixture(phase.value as Phase, role.value as RoleId, ghost.checked))
  }
  for (const field of [phase, role, ghost, state]) field.onchange = change
  append(get('switches'), phase, role, el('label', 'line', ghost, 'おばけ'), state)
  change()
}
export function boot(home: boolean, demo: boolean, title: (s: string) => void) {
  const adjust = () => {
    const viewport = window.visualViewport
    if (!viewport) return
    document.documentElement.style.setProperty(
      '--keyboard',
      Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + 'px',
    )
  }
  window.visualViewport?.addEventListener('resize', adjust)
  window.visualViewport?.addEventListener('scroll', adjust)
  if (home) return
  let send: Send = () => {
    get('status').textContent = '見本のため操作は保存されません。'
  }
  const show = room(title, (m) => send(m))
  if (demo) {
    preview(show)
    return
  }
  try {
    const id = sessionStorage.getItem('jinro:current')
    const seat: JoinResponse | null = id ? JSON.parse(localStorage.getItem(id) || 'null') : null
    if (!seat || key(seat.passphrase) !== id) throw Error()
    send = connect(
      seat,
      show,
      (s) => {
        const status = get('status')
        status.textContent = s
        if (s) {
          const link = el('a', '', 'ホームへ')
          link.href = '/'
          append(status, link)
        }
      },
      error,
    )
  } catch {
    const link = el('a', 'primary', 'ホームへ')
    link.href = '/'
    get('stage').replaceChildren(el('section', 'paper', '部屋に入り直してね。', link))
  }
}
