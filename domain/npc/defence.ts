import type { Character } from './characters'
import { fact, named } from './reasons'
import { personas } from './personas'
import type { Random } from '../random'
import type { Mind } from './mind'
import { credibility } from './credibility'

const denials = [
  /^(?:ちが|違)(?:う|います)/,
  /^やって(?:ない|ません)/,
  /^(?:人狼)?(?:じゃ|では)(?:な[ーあぁ]*い|ねー|ねえ|ありません)/,
  /^人狼なわけない/,
  /^(?:あやし|怪し)くない/,
  /^白(?:だ|です)/,
  /^(?:うそ|嘘)だ/,
  /^(?:信じて|しんじて)/,
]

// The end of the denial in the sentence. Children often start with 「えー、」 or a name.
function personalDenial(sentence: string) {
  if (/[?？]|だれ|誰|どうして|なぜ/.test(sentence)) return
  let start = 0
  // 「ゲンは、ちがうよ」 speaks about somebody else, 「ぼくは、ちがうよ」 does not.
  let other = false
  for (const clause of sentence.split(/(?<=[、,])/)) {
    const about = clause.match(/^(?:ぼく|僕|私|わたし|おれ|俺|自分)(?:は|が|を)?/)?.[0].length ?? 0
    const claim = clause.slice(about)
    for (const rule of other && !about ? [] : denials) {
      const match = claim.match(rule)
      if (
        match &&
        /^(?:よね|よ|ね|もん|じゃん|ぞ|って)?(?:[、,…〜ー]|から|ので|$)/.test(claim.slice(match[0].length))
      )
        return start + about + match[0].length
    }
    other = /[はがもを][、,]$/.test(clause) && !/^[、,]?$/.test(claim)
    start += clause.length
  }
}

export function denial(text: string, others: string[]) {
  const compact = text.replace(/\s/g, '')
  const sentences = compact.split(/[。！!]|(?<=[?？])/)
  const matches = sentences.map(personalDenial)
  if (!matches.some(Boolean)) return
  const rest = sentences.map((s, i) => s.slice(matches[i] ?? 0)).join(' ')
  return /から|ので|だって|理由|票|入れた/.test(compact) ||
    others.some((n) => rest.includes(n.replace(/\s/g, '')))
    ? 'reason'
    : 'bare'
}
export function listeners(
  players: { id: string; avatar: number; alive: boolean; isNpc: boolean }[],
  kind: 'reason' | 'bare' | 'object',
  random: Random,
  characters: Record<string, Character> = {},
) {
  const chance = { reason: 0.6, bare: 0.35, object: 0.3 }[kind]
  return players
    .filter(
      (p) =>
        p.alive &&
        p.isNpc &&
        random() <
          chance +
            (characters[p.id]?.defence ?? 0) +
            Math.max(-0.08, Math.min(0.08, (personas[p.avatar].taste[2] - 1) * 0.2)),
    )
    .map((p) => p.id)
}

export function favourable(m: Mind, id: string) {
  const votes = m.votes?.length ? m.votes : m.view.lastVote ? [m.view.lastVote] : []
  for (const vote of votes) {
    const to = vote.votes.find((t) => t.from === id && !t.random)?.to
    if (!to) continue
    if (m.claims.some((c) => c.role === 'medium' && c.result?.isWolf && c.result.playerId === to))
      return named(m, to, 'namedExileWolf', fact('exileWolf')).reason
    if (vote.round === 1 && m.history?.[vote.day]?.said[id] === to)
      return named(m, to, 'namedConsistent', fact('consistent')).reason
  }
  const clear = m.claims.find(
    (c) => c.result?.playerId === id && !c.result.isWolf && credibility(m, c, true) >= 1 && c.role === 'seer',
  )
  if (clear) return named(m, clear.from, 'namedClear', fact('seerClear')).reason
}
