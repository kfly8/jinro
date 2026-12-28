import type { Phase, RoomView, ClientMessage, PlayerView, LogEntry } from '../shared/protocol'
export type Controls = { view: RoomView | null; send: (message: ClientMessage) => void }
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

export const channels = { public: 'みんな', wolves: '人狼', private: '自分だけ', ghosts: 'おばけ' }
function dayLabel(entry?: LogEntry) {
  if (!entry) return ''
  if (entry.phase === 'lobby') return '村の広場'
  return entry.day ? entry.day + '日目' : '最初の夜'
}

// A change in visibility can renumber previously visible log entries.
export function lines(view: RoomView | null) {
  return (
    view?.log.map((entry, index) => ({
      ...entry,
      key: JSON.stringify([entry.id, entry.phase, entry.channel, entry.day, entry.from, entry.text]),
      speaker: view.players.find((p) => p.id === entry.from),
      divider: dayLabel(view.log[index - 1]) === dayLabel(entry) ? '' : dayLabel(entry),
      label: entry.channel === 'wolves' || entry.channel === 'ghosts' ? channels[entry.channel] : '',
    })) ?? []
  )
}
export function mentions(text: string, players: PlayerView[]) {
  const names = players
    .filter((p) => p.isNpc && p.name)
    .map((p) => p.name)
    .sort((a, b) => b.length - a.length)
  const parts: { text: string; ai: boolean; start: number }[] = []
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const name = names.find((n) => text.startsWith(n, i))
    if (!name) continue
    const end = i + name.length
    parts.push({ text: text.slice(start, end), ai: true, start })
    start = end
    i = end - 1
  }
  if (start < text.length) parts.push({ text: text.slice(start), ai: false, start })
  return parts
}

export function ballots(view: RoomView | null) {
  const result = view?.lastVote
  if (!view || !result) return []
  return result.votes.flatMap((vote) => {
    const from = view.players.find((p) => p.id === vote.from)
    const to = view.players.find((p) => p.id === vote.to)
    return from && to ? [{ from, to }] : []
  })
}
export function tally(view: RoomView | null) {
  const result = view?.lastVote
  if (!view || !result) return []
  return view.players
    .map((person) => ({
      person,
      exiled: result.exiled === person.id,
      marks: result.votes.filter((v) => v.to === person.id),
    }))
    .filter((item) => item.marks.length)
    .sort((a, b) => Number(b.exiled) - Number(a.exiled) || b.marks.length - a.marks.length)
}
export function nightStory(v: RoomView | null) {
  const log = v?.log ?? []
  const recap = log.filter((e) => e.phase === 'ended' && e.kind === 'result' && e.text !== v?.result?.text)
  return recap.length ? recap : log.filter((e) => ['night', 'morning'].includes(e.phase) && e.kind !== 'chat')
}

const readings: Record<string, string> = {
  決選投票: 'けっせんとうひょう',
  投票: 'とうひょう',
  追放: 'ついほう',
  人狼: 'じんろう',
  妖狐: 'ようこ',
  役: 'やく',
  準備: 'じゅんび',
  占: 'うらな',
  守: 'まも',
  確認: 'かくにん',
  結果: 'けっか',
  選: 'えら',
  招待: 'しょうたい',
  記録: 'きろく',
}
const words = new RegExp('(' + Object.keys(readings).join('|') + ')', 'g')
export function annotated(text: string) {
  return text.split(words).map((word, index) => ({ word, index, kana: readings[word] ?? '' }))
}
