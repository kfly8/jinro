import { personas } from './personas'
import type { Random } from '../random'
import type { Mind } from './mind'
import { credibility } from './credibility'

export function denial(text: string, others: string[]) {
  const compact = text.replace(/\s/g, '')
  if (/[?？]|だれ|誰|どうして|なぜ/.test(compact)) return
  const clauses = compact.split(/[。！!]/)
  const denies = clauses.some((part) => {
    const at = part.search(
      /ちがう|違う|じゃない|じゃありません|ではない|やってない|うそだ|嘘だ|(?:信じて|しんじて)(?!る|い|た|な)/,
    )
    if (at < 0 || /(?:かな|のか|ですか|なの|だろうか|じゃないの)$/.test(part)) return false
    const before = part
      .slice(0, at)
      .split(/(?:ぼく|僕|私|わたし|おれ|俺|自分)(?:は|が|を|じゃ)/)
      .at(-1)!
    return (
      !others.some((name) => before.includes(name)) &&
      !/あの人|その人|あの子|あいつ|きみ|君|あなた|彼/.test(before)
    )
  })
  if (!denies) return
  return /から|ので|だって|理由|票|入れた/.test(compact) || others.some((n) => compact.includes(n))
    ? 'reason'
    : 'bare'
}
export function listeners(
  players: { id: string; avatar: number; alive: boolean; isNpc: boolean }[],
  kind: 'reason' | 'bare' | 'object',
  random: Random,
) {
  const chance = { reason: 0.6, bare: 0.35, object: 0.3 }[kind]
  return players
    .filter((p) => p.alive && p.isNpc && random() < chance + ((personas[p.avatar].taste?.[2] ?? 1) - 1) * 0.2)
    .map((p) => p.id)
}

export function favourable(m: Mind, id: string) {
  const votes = m.votes?.length ? m.votes : m.view.lastVote ? [m.view.lastVote] : []
  for (const vote of votes) {
    const to = vote.votes.find((t) => t.from === id && !t.random)?.to
    if (!to) continue
    if (m.claims.some((c) => c.role === 'medium' && c.result?.isWolf && c.result.playerId === to))
      return '霊媒師が人狼と言った人に投票した'
    if (vote.round === 1 && m.history?.[vote.day]?.said[id] === to) return '言った通りに投票した'
  }
  if (
    m.claims.some(
      (c) =>
        c.result?.playerId === id && !c.result.isWolf && credibility(m, c, true) >= 1 && c.role === 'seer',
    )
  )
    return '占い師に人狼じゃないと言われた'
}
