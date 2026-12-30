import { reasonWords } from '../domain/npc/reasons'
import { living } from '../domain/game'
import { mind, type Session } from './session'
import type { Clock } from './state'
import { schedule } from './speakers'
import { record } from './history'
import { discussion, unanswered } from '../domain/npc/conversation'
import { evidence } from '../domain/npc/evidence'
import { chooseHunch, decide, voteReason } from '../domain/npc/strategy'
import type { State } from './state'

function resetGame(r: Session, c: Clock) {
  const s = r.state
  r.game = c.id?.() ?? String(s.serial)
  r.hints = {}
  r.history = {}
  r.hunches = {}
  r.independent = []
  r.defences = []
  r.greeted = []
  r.votes = []
  r.asked = []
  r.failures = 0
  r.exhausted = false
}
function morning(r: Session, c: Clock) {
  const s = r.state
  if (!r.exhausted && s.ai === 'resting') {
    s.ai = 'on'
    r.failures = 0
  }
  r.voteWordings = []
  r.turns = []
  r.told = []
  r.counts = {}
  r.hunches = {}
  r.independent = []
  r.defences = []
  for (const p of living(s).filter((p) => p.isNpc)) {
    const id = chooseHunch(mind(r, p, c.now), c.random)
    if (id) r.hunches[p.id] = id
    if (c.random() >= 0.55) r.independent.push(p.id)
  }
  schedule(r, c)
}
export function enterPhase(r: Session, old: State, c: Clock) {
  const s = r.state
  r.next = r.publish = r.pending = r.preferred = undefined
  if (s.phase === 'role') resetGame(r, c)
  if (s.phase === 'day') morning(r, c)
  if (s.lastVote && (old.phase === 'vote' || old.phase === 'runoff')) (r.votes ??= []).push(s.lastVote)
  if (s.phase === 'vote') {
    const m = mind(r, living(s)[0], c.now)
    record(r).missed = [...unanswered(m, discussion(m))]
  }

  precommit(r, c)
}
function precommit(r: Session, c: Clock) {
  const s = r.state
  r.reasons = {}
  // Precommit NPC actions before a human can end the phase early.
  for (const p of s.players.filter((p) => p.isNpc && (p.alive || s.hunter === p.id))) {
    const m = mind(r, p, c.now)
    const facts = s.phase === 'vote' || s.phase === 'runoff' ? evidence(m) : undefined
    p.choice = decide(m, c.random, facts)
    if (p.choice && facts) {
      const chosen = reasonWords(m, voteReason(m, facts, p.choice), c.random, r.voteWordings)
      r.reasons[p.id] = chosen.text
      if (chosen.wording) (r.voteWordings ??= []).push(chosen.wording)
    }
  }
}
