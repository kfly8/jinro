import { names } from '../../engine/state'
import type { Intent, Mind, Turn } from './strategy'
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

export function question(m: Mind, chat: ReturnType<typeof discussion>) {
  const v = m.view
  const players = v.players.filter((p) => p.alive && p.id !== v.you.id)
  const byId = (id?: string) => v.players.find((p) => p.id === id)
  const asked = (m.turns ?? []).filter((t) => t.kind === 'ask' && !t.human)
  const count = (topic: Topic) => asked.filter((t) => t.topic === topic).length
  const offers: { score: number; intent: Extract<Intent, { kind: 'ask' }> }[] = []
  function offer(id: string, topic: Topic, detail: string, question: string, score: number) {
    if (topic === asked.at(-1)?.topic || count(topic) >= (topic === 'opinion' ? 2 : 1)) return
    const key = JSON.stringify([id, topic, detail])
    if (m.asked?.includes(key)) return
    offers.push({ score, intent: { kind: 'ask', name: byId(id)?.name ?? '', question, topic, key } })
  }
  const waiting = (t: Turn) => !chat.replies.some((r) => r.speaker.name === t.name && r.line.id > t.line)
  const seers = new Set(m.claims.filter((c) => c.role === 'seer' && byId(c.from)?.alive).map((c) => c.from))
  for (const p of players.filter((p) => !p.isNpc)) {
    const last = asked.findLast((t) => t.name === p.name)
    if (last && waiting(last)) continue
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
    const claim = m.claims.findLast((c) => c.from === p.id && c.day === v.day)
    if (claim) {
      const read = byId(claim.result?.playerId)
      if (read && claim.role === 'seer')
        offer(p.id, 'claim', read.id, read.name + 'さんを占ったのはどうして？', 10)
      else offer(p.id, 'claim', claim.role, names[claim.role] + 'と名乗ったのはどうして？', 10)
    }
    const reply = chat.replies.findLast((r) => r.speaker.id === p.id)
    if (reply?.subject && reply.sign > 0)
      offer(p.id, 'why', reply.subject.id, reply.subject.name + 'さんの名前を出したのはどうして？', 9)
    if (!reply && !claim) offer(p.id, 'opinion', String(v.day), 'だれがあやしいと思う？', 6)
    if (!reply && !last && !claim) offer(p.id, 'trust', String(v.day), '今いちばん信じてるのはだれ？', 5)
  }
  if (seers.size >= 2) offer('', 'rivals', [...seers].join(), '占い師が何人もいるけど、だれを信じる？', 11)
  // Only ask an NPC a question we can answer on an already available turn.
  const npcAsked = asked.some((t) => v.players.some((p) => p.isNpc && p.name === t.name))
  if (!npcAsked && v.endsAt !== null && v.endsAt - v.now > 26000) {
    for (const p of players) {
      if (p.isNpc && m.available?.includes(p.id))
        offer(p.id, 'opinion', String(v.day), 'だれがあやしいと思う？', 4)
    }
  }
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
  return offers.sort((a, b) => b.score - a.score)[0]
}
