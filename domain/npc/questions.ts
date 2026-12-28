import { names } from '../roles'
import type { Intent, Mind, Participant } from './mind'
import type { discussion } from './conversation'

export type Topic =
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

type Offer = (id: string, topic: Topic, detail: string, question: string, score: number) => void
type Chat = ReturnType<typeof discussion>
function prepare(m: Mind, chat: Chat) {
  const v = m.view
  const players = chat.players.filter((p) => p.id !== v.you.id)
  const roster = new Map(v.players.map((p) => [p.id, p]))
  const byId = (id?: string) => (id === undefined ? undefined : roster.get(id))
  const asked = (m.turns ?? []).filter((t) => t.kind === 'ask' && !t.human)
  const counts = new Map<Topic, number>()
  for (const { topic } of asked) if (topic) counts.set(topic, (counts.get(topic) ?? 0) + 1)
  const waiting = (t: (typeof asked)[number]) =>
    !chat.replies.some((r) => r.speaker.name === t.name && r.line.id > t.line)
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
      offer(
        p.id,
        'switch',
        said.id + '/' + target.id,
        'きのう' + said.name + 'さんから' + target.name + 'さんに変えたのはなぜ？',
        12,
      )
    offer(p.id, 'vote', target.id, 'きのう' + target.name + 'さんに入れたのはどうして？', 8)
  }
}
function claimQuestion({ m, v, byId }: Context, p: Participant, offer: Offer) {
  const claim = m.claims.findLast((c) => c.from === p.id && c.day === v.day)
  if (claim) {
    const read = byId(claim.result?.playerId)
    if (read && claim.role === 'seer')
      offer(p.id, 'claim', read.id, read.name + 'さんを占ったのはどうして？', 10)
    else offer(p.id, 'claim', claim.role, names[claim.role] + 'と名乗ったのはどうして？', 10)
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
    if (reply?.subject && reply.sign > 0)
      offer(p.id, 'why', reply.subject.id, reply.subject.name + 'さんの名前を出したのはどうして？', 9)
    if (!reply && !claim) offer(p.id, 'opinion', String(v.day), 'だれがあやしいと思う？', 6)
    if (!reply && !last && !claim) offer(p.id, 'trust', String(v.day), '今いちばん信じてるのはだれ？', 5)
  }
}
function npcQuestions({ m, v, asked, players }: Context, offer: Offer) {
  // Only ask an NPC a question we can answer on an already available turn.
  const npcAsked = asked.some((t) => v.players.some((p) => p.isNpc && p.name === t.name))
  if (!npcAsked && m.remaining !== null && m.remaining > 26000) {
    for (const p of players) {
      if (p.isNpc && m.available?.includes(p.id))
        offer(p.id, 'opinion', String(v.day), 'だれがあやしいと思う？', 4)
    }
  }
}
function roomQuestions({ v, chat, asked, seers }: Context, offer: Offer) {
  if (seers.size >= 2) offer('', 'rivals', [...seers].join(), '占い師が何人もいるけど、だれを信じる？', 11)
  if (
    asked.filter((t) => !t.name).length < 2 &&
    (!asked.length || asked.at(-1)?.line !== chat.lines.at(-1)?.id)
  ) {
    if (v.settings.roles.seer) {
      if (!seers.size) offer('', 'reveal', '', '占い師さん、今のうちに名乗ってくれる？', 3)
      else offer('', 'divine', String(v.day), '今夜はだれを占ってほしい？', 3)
    }
    if (chat.lines.length >= 3) offer('', 'quiet', '', '静かな人とよく話す人、どっちに注目する？', 2)
    offer('', 'wolf', '', '自分が人狼なら、どうやってみんなをだます？', 1)
  }
}
export function question(m: Mind, chat: Chat) {
  const context = prepare(m, chat)
  const { asked, counts, byId } = context
  const offers: { score: number; intent: Extract<Intent, { kind: 'ask' }> }[] = []
  function offer(id: string, topic: Topic, detail: string, question: string, score: number) {
    if (topic === asked.at(-1)?.topic || (counts.get(topic) ?? 0) >= (topic === 'opinion' ? 2 : 1)) return
    const key = JSON.stringify([id, topic, detail])
    if (m.asked?.includes(key)) return
    offers.push({ score, intent: { kind: 'ask', name: byId(id)?.name ?? '', question, topic, key } })
  }

  humanQuestions(context, offer)
  roomQuestions(context, offer)
  npcQuestions(context, offer)
  return offers.sort((a, b) => b.score - a.score)[0]
}
