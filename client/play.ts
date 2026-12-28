import type { Phase, RoomView, ActionPrompt, RoleId } from '../shared/protocol'
import { append, button, el, modal, ruby, type Send } from './dom'
import { avatar, roleName, description, cardBack } from './art'
import { claim } from './discussion'

const directions: Record<Phase, string> = {
  lobby: '人数と役を決めて、みんなを招待しよう。',
  role: 'カードを押して、自分だけで役を見てね。',
  night: '夜が明けるまで、静かに待とう。',
  morning: '昨夜の村の様子を確かめよう。',
  day: 'だれが人狼か、みんなで話し合おう。',
  vote: '村から追放する人をひとり選んでね。',
  runoff: '同じ票数だった人からひとり選んでね。',
  verdict: 'だれがだれに投票したか見てみよう。',
  hunter: 'ハンターが選ぶのを待とう。',
  ended: 'みんなの役と村の記録を見てみよう。',
}
const abilities = { divine: '占う', attack: 'おそう', guard: '守る', shoot: 'いっしょに村を去る' }
export function instruction(v: RoomView) {
  const p = v.prompts.find((p) => p.type === 'target')
  if (p?.type === 'target') return abilities[p.ability] + '人をひとり選んでね。'
  if (v.phase === 'lobby' && !v.you.isHost) return 'みんながそろうまで待とう。'
  if (v.phase !== 'ended' && !v.you.alive) return 'おばけになって、村を見守ろう。'
  if (v.prompts.some((p) => p.type === 'sleep')) return 'おやすみを押して朝を待とう。'
  if (!v.prompts.length && ['night', 'vote', 'runoff', 'role'].includes(v.phase))
    return 'みんながそろうまで待とう。'
  return directions[v.phase]
}
function choices(v: RoomView, p: Extract<ActionPrompt, { candidates: string[] }>, send: Send) {
  const box = el('div', 'choices')
  for (const id of p.candidates) {
    const player = v.players.find((person) => person.id === id)
    if (!player) continue
    const b = button(el('span', 'line', avatar(player), player.name, p.chosen === id ? ' ✓' : ''), () =>
      send({ type: p.type, playerId: id }),
    )
    b.setAttribute('aria-pressed', String(id === p.chosen))
    append(box, b)
  }
  return box
}
export function reveal(id: RoleId) {
  const d = modal('あなたの役', description(id))
  d.className = 'secret'
  const close = () => {
    if (document.hidden) d.close()
  }
  document.addEventListener('visibilitychange', close)
  d.addEventListener('close', () => document.removeEventListener('visibilitychange', close))
}
export function actions(v: RoomView, send: Send) {
  const box = el('section', 'actions')
  const role = v.you.role
  if (v.phase === 'role' && role)
    append(
      box,
      button(
        el('span', 'cardBack', cardBack(), el('small', '', '押して役を見る')),
        () => reveal(role),
        'card',
      ),
    )
  for (const p of v.prompts) {
    switch (p.type) {
      case 'confirmRole':
        append(
          box,
          button('役を確認した', () => send({ type: p.type }), 'primary'),
        )
        break
      case 'sleep':
        append(
          box,
          button('おやすみ', () => send({ type: p.type }), 'primary'),
        )
        break
      case 'readyToVote':
        append(
          box,
          button(
            p.ready ? '準備できた ✓　取り消す' : el('span', '', 'もう', ruby('投票', 'とうひょう'), 'できる'),
            () => send({ type: p.type, ready: !p.ready }),
            'primary',
          ),
        )
        break
      case 'claim':
        append(
          box,
          button('役を名乗る', () => claim(v, send)),
        )
        break
      default:
        append(box, choices(v, p, send))
    }
  }
  return box
}
export function votes(v: RoomView) {
  const result = v.lastVote
  const box = el('section', 'votes')
  if (!result) return box
  const name = (id: string) => v.players.find((p) => p.id === id)?.name ?? '―'
  append(box, el('h3', '', result.round === 2 ? '決選投票' : '投票の結果'))
  result.votes.forEach((vote, index) => {
    const row = el('div', 'ballot', el('span', '', name(vote.from)), ' → ', el('strong', '', name(vote.to)))
    row.style.animationDelay = index * 130 + 'ms'
    append(box, row)
  })
  append(
    box,
    el(
      'p',
      '',
      result.exiled
        ? name(result.exiled) + ' を追放しました。'
        : result.round === 1
          ? '同じ票数なので決選投票です。'
          : '追放はありません。',
    ),
  )
  return box
}
export function ending(v: RoomView, send: Send) {
  const box = el('section', 'ending')
  if (!v.result) return box
  const team = { village: '村', wolves: '人狼', fox: '妖狐', jester: 'てるてる坊主' }[v.result.winner]
  append(box, el('h2', '', team + 'の勝ち！'), el('p', '', v.result.text))
  if (v.you.isHost)
    append(
      box,
      button('もう一度遊ぶ', () => send({ type: 'rematch' }), 'primary'),
    )
  const nights = new Map<number, HTMLElement>()
  for (const item of v.log) {
    if (!['night', 'morning'].includes(item.phase) || item.kind === 'chat') continue
    const n = item.phase === 'morning' ? Math.max(0, item.day - 1) : item.day
    if (!nights.has(n)) nights.set(n, el('section', 'night', el('h3', '', n ? n + '日目の夜' : '最初の夜')))
    append(nights.get(n)!, el('p', '', item.text))
  }
  append(box, ...nights.values())
  return box
}
export function roster(v: RoomView, send: Send) {
  const list = el('div', 'people')
  for (const p of v.players) {
    const tags = [
      p.id === v.you.id ? '自分' : '',
      p.isHost ? '部屋主' : '',
      p.isNpc ? 'AI' : !p.connected ? '接続なし' : '',
      !p.alive ? 'おばけ' : '',
      p.ready ? '準備済み' : '',
      v.result?.winners.includes(p.id) ? '勝ち' : '',
    ].filter(Boolean)
    const meta = el('div', '', el('b', '', p.name), el('small', '', tags.join('・')))
    if (p.role && (p.id !== v.you.id || v.phase === 'ended' || !v.you.alive)) append(meta, roleName(p.role))
    if (p.claim) append(meta, el('small', '', '名乗り　', roleName(p.claim)))
    const row = el('div', 'person', avatar(p), meta)
    if (v.phase === 'lobby' && v.you.isHost && !p.isNpc && p.id !== v.you.id)
      append(
        row,
        button('外す', () => {
          const d = modal(
            '席を空ける',
            el('p', '', p.name + 'を部屋から外しますか？'),
            button('外す', () => {
              send({ type: 'kick', playerId: p.id })
              d.close()
            }),
          )
        }),
      )
    append(list, row)
  }
  return el('aside', 'paper', el('h2', '', '村のみんな　' + v.players.length + '人'), list)
}
