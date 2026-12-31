import type { Random } from '../random'
import { chooseWords, fill } from './wording'
import { prompts } from './claim-phrases'
import type { Mind, Participant } from './mind'
import { waitingFor, type discussion } from './conversation'
import { personas } from './personas'

export type Topic =
  | keyof typeof prompts
  | 'claim'
  | 'vote'
  | 'opinion'
  | 'trust'
  | 'reveal'
  | 'quiet'
  | 'wolf'
  | 'why'
  | 'switch'
  | 'rivals'
  | 'divine'

const why = /なぜ|どうして|理由|なんで|わけ/
const who = /だれ|誰|どの人/
export const questionRules: Record<Topic, RegExp[]> = {
  reading: prompts.reading.requires,
  outcome: prompts.outcome.requires,
  next: prompts.next.requires,
  guard: prompts.guard.requires,
  aim: prompts.aim.requires,
  claim: [/占/, why],
  vote: [/票|入れ/, why],
  opinion: [/だれ|誰|どの人|人はいる|人いる/, /あやし|怪し|気になる|疑|うたが/],
  trust: [who, /信じ|信用|味方/],
  reveal: [/占い師/, /名乗|なのっ|出て|教えて/],
  quiet: [/静か|無口|話さない|おとなしい/, /よく話|おしゃべり|よくしゃべ/, /どっち|どちら/],
  wolf: [/人狼|狼/, /だま|騙|かくれ|隠れ/],
  why: [/名前|疑|うたが|あやし|怪し|挙げ|あげた|候補|選/, why],
  switch: [/変え|替え|変わ|かえた|かわった/, why],
  rivals: [/占い/, /何人|複数|ふたり|二人|どの|何名|どっち|どちら|だれ|誰/, /信じ|信用/],
  divine: [who, /占っ|占う|占いの/],
}
export const questionLines: Record<Topic, (subject: string, other?: string) => string[]> = {
  switch: (said, to) => [
    'きのう' + said + 'さんから' + to + 'さんに変えたのはなぜ？',
    said + 'さんから' + to + 'さんに変えた理由は？',
  ],
  vote: (to) => ['きのう' + to + 'さんに入れたのはどうして？', to + 'さんに昨日投票した理由は？'],
  reading: () => [...prompts.reading.lines],
  outcome: (name) => prompts.outcome.lines.map((l) => fill(l, name)),
  next: () => [...prompts.next.lines],
  guard: () => [...prompts.guard.lines],
  aim: () => [...prompts.aim.lines],
  claim: (subject) => [subject + 'さんを占ったのはどうして？', 'なぜ' + subject + 'さんを占ったの？'],
  why: (name) => [name + 'さんの名前を出したのはどうして？', 'なぜ' + name + 'さんを候補に挙げたの？'],
  opinion: () => ['だれがあやしいと思う？', '今、疑ってるのはだれ？'],
  trust: () => ['今いちばん信じてるのはだれ？', 'だれを味方だと思う？'],
  rivals: () => ['占い師が何人もいるけど、だれを信じる？', 'どの占い師を信用する？'],
  reveal: () => ['占い師さん、今のうちに名乗ってくれる？', '占い師さんは今出てきてくれる？'],
  divine: () => ['今夜はだれを占ってほしい？', '次に占うならだれがいい？'],
  quiet: () => ['静かな人とよく話す人、どっちに注目する？', 'おしゃべりな人と無口な人、どちらが気になる？'],
  wolf: () => ['自分が人狼なら、どうやってみんなをだます？', '人狼になったらどうやってかくれる？'],
}
type Offer = (
  id: string,
  topic: Topic,
  detail: string,
  score: number,
  subject?: string,
  other?: string,
) => void
type Chat = ReturnType<typeof discussion>
function prepare(m: Mind, chat: Chat) {
  const v = m.view
  const players = chat.players.filter((p) => p.id !== v.you.id)
  const roster = new Map(v.players.map((p) => [p.id, p]))
  const byId = (id?: string) => (id === undefined ? undefined : roster.get(id))
  const asked = (m.turns ?? []).filter((t) => t.kind === 'ask' && !t.human)
  const counts = new Map<Topic, number>()
  for (const { topic } of asked) if (topic) counts.set(topic, (counts.get(topic) ?? 0) + 1)
  const waiting = (t: (typeof asked)[number]) => waitingFor(m, chat, t)
  const seers = new Set(m.claims.filter((c) => c.role === 'seer' && byId(c.from)?.alive).map((c) => c.from))

  return { m, v, players, byId, asked, counts, waiting, seers, chat }
}
type Context = ReturnType<typeof prepare>
function ballotQuestions({ v, m, byId, chat }: Context, p: Participant, offer: Offer) {
  const vote = v.lastVote
  const to = vote?.day === v.day - 1 && vote.votes.find((t) => t.from === p.id && !t.random)?.to
  // An NPC would have to call itself by its name.
  const target = to && to !== v.you.id ? byId(to) : undefined
  if (target) {
    const said = byId(m.history?.[v.day - 1]?.said[p.id])
    // A runoff may have left no other choice.
    if (vote?.round === 1 && said && said.id !== target.id && chat.lines.some((e) => e.from === p.id))
      offer(p.id, 'switch', said.id + '/' + target.id, 12, said.name, target.name)
    offer(p.id, 'vote', target.id, 8, target.name)
  }
}
function claimQuestion({ m, v, byId }: Context, p: Participant, offer: Offer) {
  const claim = m.claims.findLast((c) => c.from === p.id && c.day === v.day)
  if (claim) {
    const read = byId(claim.result?.playerId)
    if (read && claim.role === 'seer') offer(p.id, 'claim', read.id, 4, read.name)
  }
  return claim
}
function humanQuestions(context: Context, offer: Offer) {
  const { players, asked, waiting, v, chat } = context
  for (const p of players.filter((p) => !p.isNpc)) {
    const last = asked.findLast((t) => t.name === p.name)
    if (last && waiting(last)) continue

    ballotQuestions(context, p, offer)
    const claim = claimQuestion(context, p, offer)
    const reply = chat.replies.findLast((r) => r.speaker.id === p.id)
    if (reply?.subject && reply.sign > 0) offer(p.id, 'why', reply.subject.id, 9, reply.subject.name)
    if (!reply && !claim) offer(p.id, 'opinion', String(v.day), 6)
    if (!reply && !last && !claim) offer(p.id, 'trust', String(v.day), 5)
  }
}
function npcQuestions({ m, v, asked, players }: Context, offer: Offer) {
  // Only ask an NPC a question we can answer on an already available turn.
  const npcAsked = asked.some((t) => v.players.some((p) => p.isNpc && p.name === t.name))
  if (!npcAsked && m.remaining !== null && m.remaining > 26000) {
    for (const p of players) {
      if (p.isNpc && m.available?.includes(p.id)) offer(p.id, 'opinion', String(v.day), 4)
    }
  }
}
function roomQuestions({ m, v, chat, asked, seers }: Context, offer: Offer) {
  if (seers.size >= 2) offer('', 'rivals', [...seers].join(), 11)
  if (
    asked.filter((t) => !t.name).length >= 2 ||
    (asked.length && asked.at(-1)?.line === chat.lines.at(-1)?.id)
  )
    return
  if (v.settings.roles.seer) {
    if (!m.claims.some((c) => c.role === 'seer')) offer('', 'reveal', '', 3)
    else offer('', 'divine', String(v.day), 3)
  }
  if (chat.lines.length >= 3) offer('', 'quiet', '', 2)
  offer('', 'wolf', '', 1)
}
// Stands in for the asker's own name, which could also be a part of another name.
const SELF = '\u0000'
export function question(m: Mind, chat: Chat, random: Random = () => 0) {
  const context = prepare(m, chat)
  const { asked, counts, byId } = context
  const offers: { id: string; topic: Topic; key: string; score: number; subject: string; other?: string }[] =
    []
  const offer: Offer = (id, topic, detail, score, subject = '', other) => {
    if (topic === asked.at(-1)?.topic || (counts.get(topic) ?? 0) >= (topic === 'opinion' ? 2 : 1)) return
    const key = JSON.stringify([id, topic, detail])
    if (!m.asked?.includes(key)) offers.push({ id, topic, key, score, subject, other })
  }
  humanQuestions(context, offer)
  roomQuestions(context, offer)
  npcQuestions(context, offer)
  const best = offers.sort((a, b) => b.score - a.score)[0]
  if (!best) return
  const { topic, key, id, subject, other, score } = best
  const lines = questionLines[topic](subject, other)
  const { text, wording } = chooseWords(m, 'ask/' + topic, lines, random)
  const self = m.view.players.find((p) => p.id === m.view.you.id)!
  const own = (name?: string) => (name === self.name ? SELF : name)
  const spoken = questionLines[topic](own(subject)!, own(other))[lines.indexOf(text)]
  return {
    score,
    intent: {
      kind: 'ask' as const,
      topic,
      key,
      name: byId(id)?.name ?? '',
      question: text,
      spoken: spoken.includes(SELF) ? spoken.replace(SELF + 'さん', personas[self.avatar].first) : undefined,
      wording,
    },
  }
}
