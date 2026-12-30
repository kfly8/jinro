import type { Mind, Told, Turn } from './mind'
import type { Game } from '../game'
import { namedPlayers, rolePattern } from './claims'
import { today, opinion } from './conversation'
export function latestMention(m: Mind, lines = today(m)) {
  const v = m.view
  const self = v.players.find((p) => p.id === v.you.id)!
  return lines.findLast((e) => e.kind === 'chat' && e.from !== self.id && e.text.includes(self.name))
}

const suspicion =
  /あやし|怪し|疑|うたが|人狼|じんろう|おおかみ|狼|投票|とうひょう|票|入れ|いれ|追放|吊|うそ|嘘/
// 「人狼と村人、どっち？」 asks about a role.
const eitherRole = new RegExp(`(?:${rolePattern})(?:と|か|、)+(?:${rolePattern})`)
// A claim answers these, so it may come instead of a reply.
export function invitesClaim(text: string) {
  return (
    opinionQuestion(text) ||
    /(?:占い師|うらないし|霊媒師).{0,3}(?:いる|いま|いな|どこ|だれ|誰|出て|名乗)/.test(text)
  )
}
// Whom to suspect or vote for. Whom to trust is another question: its answer is no suspect.
export function opinionQuestion(text: string) {
  if (/信じ|しんじ|信用|信頼|味方/.test(text)) return false
  if (/投票した(?!い|ら)|投票しました|入れた(?!い|ら)|いれた(?!い|ら)|票をもらった/.test(text)) return false
  if (eitherRole.test(text)) return false
  if (/(?:^|は|こと|さん|くん|ちゃん|[、,。!！?？\s])どう(?:思|おも)う/.test(text)) return true
  if (/(?:怪しい|あやしい)(?:人|ひと|やつ|子)(?:って|は|、)?(?:いる|いない|いそう)/.test(text)) return true
  return /(?:だれ|誰)(?!も)|どの人|どっち|どちら/.test(text) && suspicion.test(text)
}

export function namedQuestion(
  view: Pick<Mind['view'], 'players' | 'day' | 'log'>,
  id: string,
  lines = today({ view }),
  turns?: Turn[],
) {
  const self = view.players.find((p) => p.id === id)!

  const own = lines.findLast((e) => e.from === self.id)?.id ?? 0
  // A line that was being written when the question came does not answer it.
  const last = turns?.findLast((t) => t.from === self.id && t.line === own)?.seen ?? own
  return lines.findLast(
    (e) =>
      e.id > last &&
      e.kind === 'chat' &&
      (opinionQuestion(e.text) || /[?？]|教えて|なぜ|どうして|なんで/.test(e.text)) &&
      namedPlayers(e.text, view.players).find((x) => x.player.alive && x.player.isNpc)?.player.id === id &&
      view.players.some((p) => p.id === e.from && p.alive && !p.isNpc),
  )
}

export function directQuestion(...args: Parameters<typeof namedQuestion>) {
  const question = namedQuestion(...args)
  return question && opinionQuestion(question.text) ? question : undefined
}

type PublicDay = Pick<Game, 'day' | 'log' | 'claims' | 'players'>
export function accusations(s: PublicDay, id: string, turns: Turn[] = [], told: Told[] = []) {
  const player = s.players.find((p) => p.id === id)!
  const reports = s.claims
    .filter((c) => c.day === s.day && c.result?.playerId === id && c.result.isWolf)
    .map((c) => ({ from: c.from, line: c.line ?? 0, direct: true as const }))
  const human = s.log
    .filter(
      (e) =>
        e.day === s.day &&
        e.phase === 'day' &&
        e.channel === 'public' &&
        e.kind === 'chat' &&
        e.from !== id &&
        !told.some((t) => t.line === e.id && t.reports.includes(id)) &&
        s.players.some((p) => p.id === e.from && !p.isNpc) &&
        opinion(e.text, player.name, s.players) > 0,
    )
    .map((e) => ({ from: e.from!, line: e.id, direct: true as const }))
  const npc = turns
    .filter((t) => t.target === id)
    .map((t) => ({ from: t.from, line: t.line, direct: false as const, why: t.why }))
  return [...reports, ...human, ...npc].sort((a, b) => a.line - b.line)
}

// Compare raw log ids here, before projection renumbers them.
export function pressure(s: PublicDay, id: string, turns?: Turn[], told?: Told[]) {
  const last = s.log.findLast((e) => e.day === s.day && e.from === id && e.channel === 'public')
  const seen = turns?.findLast((t) => t.from === id && t.line === last?.id)?.seen ?? last?.id
  const all = accusations(s, id, turns, told)
  const fresh = all.filter((a) => seen === undefined || a.line > seen)
  const latest =
    fresh.some((a) => a.direct) || new Set(fresh.map((a) => a.from)).size >= 2 ? fresh.at(-1) : undefined
  return {
    accusedToday: all.length > 0,
    accuser: latest?.from,
    accuserLine: latest?.line,
    accuserWhy: latest?.direct ? undefined : latest?.why,
  }
}

export function freshAccuser(s: PublicDay, id: string, turns?: Turn[], told?: Told[]) {
  return pressure(s, id, turns, told).accuser
}
