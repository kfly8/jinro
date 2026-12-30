import { roles } from './roles'
import type { Phase, RoleId, RoomView, ClientMessage, PlayerView, LogEntry } from '../shared/protocol'
export type Controls = { view: RoomView | null; send: (message: ClientMessage) => void }
const directions: Record<Phase, string> = {
  lobby: '人数と役を決めて、みんなを招待しよう。',
  role: 'カードを押して、自分だけで役を見てね。',
  night: '夜が明けるまで、静かに待とう。',
  morning: '昨夜の村の様子を確かめよう。',
  day: 'だれが人狼か、みんなで話し合おう。',
  vote: 'だれに投票する？',
  runoff: '決選投票　だれに投票する？',
  verdict: 'だれがだれに投票したか見てみよう。',
  hunter: 'ハンターが選ぶのを待とう。',
  ended: 'みんなの役と村の記録を見てみよう。',
}
const questions = {
  divine: 'だれを占う？',
  attack: 'だれをおそう？',
  guard: 'だれを守る？',
  shoot: 'だれと村を去る？',
}
export const verbs = {
  divine: 'を占う',
  attack: 'をおそう',
  guard: 'を守る',
  shoot: 'と村を去る',
  vote: 'に投票する',
}
/** The step this player is at. The role card comes first, even when the village has moved on. */
export function stage(v: RoomView): Phase {
  return v.prompts.some((p) => p.type === 'confirmRole') ? 'role' : v.phase
}
export function focused(v: RoomView | null) {
  return (
    !!v &&
    (stage(v) === 'role' ||
      (v.you.alive && ['night', 'vote', 'runoff'].includes(v.phase)) ||
      v.prompts.some((p) => p.type === 'target'))
  )
}
const firstNight: Partial<Record<RoleId, string>> = {
  werewolf: '最初の夜は、まだおそえないよ',
  seer: '占いは明日の夜からだよ',
  knight: '守れるのは明日の夜からだよ',
}

function waitingForOthers(v: RoomView) {
  return (
    v.you.alive &&
    ['role', 'morning', 'verdict', 'day'].includes(v.phase) &&
    v.players.find((p) => p.id === v.you.id)?.ready
  )
}

export function instruction(v: RoomView) {
  if (waitingForOthers(v)) return 'みんなを待っているよ'
  if (stage(v) === 'role') return directions.role
  const p = v.prompts.find((p) => p.type === 'target')
  const role = v.you.role
  const prefix = role ? roles[role][0] + 'のあなたへ　' : ''
  if (p) return prefix + questions[p.ability]
  if (v.phase === 'lobby' && !v.you.isHost) return 'みんながそろうまで待とう。'
  if (v.phase === 'hunter') return directions.hunter
  if (v.phase !== 'ended' && !v.you.alive) return 'おばけになって、村を見守ろう。'
  if (v.phase === 'night') {
    const message = !v.day && role ? firstNight[role] : undefined
    return prefix + (message ?? '今夜はおやすみ')
  }
  return directions[v.phase]
}
export function hint(v: RoomView) {
  const p = v.prompts.find((p) => p.type === 'target')
  if (p)
    return {
      divine: '朝、人狼かどうかがわかるよ。',
      guard: '人狼から守るよ。同じ人は続けて守れないよ。',
      attack: '仲間の希望も合わせて、ひとりをおそうよ。',
      shoot: '選んだ人もいっしょに村を去るよ。',
    }[p.ability]
  if (v.phase === 'vote') return 'いちばん票の多い人が追放されるよ。'
  if (v.phase === 'runoff') return '同じ票数だったので決選投票。次も同じなら追放なし。'
  if (v.you.role === 'werewolf') {
    const pack = v.players.filter((q) => q.id !== v.you.id && q.role === 'werewolf')
    return pack.length
      ? '仲間は' + pack.map((q) => q.name + 'さん').join('、') + 'だよ。'
      : '人狼はあなたひとりだよ。'
  }
  return '「おやすみ」を押して朝を待とう。'
}

export function chatText(text: string) {
  return text.replace(/\r\n?|\n/g, ' ').trim()
}

export const channels = { public: 'みんな', wolves: '人狼', private: '自分だけ', ghosts: 'おばけ' }
function dayLabel(entry?: LogEntry) {
  if (!entry) return ''
  if (entry.phase === 'lobby') return '村の広場'
  return entry.day ? entry.day + '日目' : '最初の夜'
}

// A reply right below its source needs no quote.
function quoted(view: RoomView, entry: LogEntry, index: number) {
  const source = view.log.findIndex((e) => e.id === entry.replyTo)
  if (source < 0 || source >= index - 1) return ''
  const { from, text } = view.log[source]
  return (view.players.find((p) => p.id === from)?.name ?? '') + '「' + text + '」'
}
// A change in visibility can renumber previously visible log entries.
export function lines(view: RoomView | null) {
  return (
    view?.log.map((entry, index) => ({
      ...entry,
      key: JSON.stringify([entry.id, entry.phase, entry.channel, entry.day, entry.from, entry.text]),
      speaker: view.players.find((p) => p.id === entry.from),
      quote: quoted(view, entry, index),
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
    return from && to ? [{ ...vote, from, to }] : []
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
  占い師: 'うらないし',
  霊媒師: 'れいばいし',
  騎士: 'きし',
  村人: 'むらびと',
  猫又: 'ねこまた',
  狂人: 'きょうじん',
  坊主: 'ぼうず',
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
const words = new RegExp('(　|' + Object.keys(readings).join('|') + ')', 'g')
export function annotated(text: string) {
  if (!text) return []
  return text.split(words).map((word, index) => ({ word, index, kana: readings[word] ?? '' }))
}

export function claimWolf(v: RoomView | null, role: RoleId, target: string) {
  if (v?.you.role !== role) return false
  return v.results.find((r) => r.id === target)?.wolf ?? false
}

export function readingHint(v: RoomView | null) {
  if (!v?.results.length) return ''
  const { madman, fox } = v.settings.roles
  const names = [madman && roles.madman[0], fox && roles.fox[0]].filter(Boolean).join('と')
  return names ? names + 'も「人狼ではなかった」と出るよ' : ''
}

export function verdictText(v: RoomView | null) {
  if (!v?.lastVote) return ''
  const first = tally(v)[0]
  if (first?.exiled) return first.marks.length + '票を集めて、' + first.person.name + 'さんが追放されました'
  return '同じ票数だったので' + (v.lastVote.round === 1 ? '決選投票' : '追放なし')
}
