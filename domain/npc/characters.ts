import { shuffle, type Random } from '../random'
import type { RoleCounts, RoleId } from '../game'

type Liar = 'werewolf' | 'madman' | 'villager'
export type Character = {
  name: string
  kana: string
  // Shown under the name once the game is over.
  habit: string
  // For the model: how to talk, never what to decide.
  tone: string
  // Chances of coming forward with a real role. `counter`: against a rival. `opening`: a harmless first
  // result, or every such result would come from a liar. `clear`: a later harmless one. `volunteer`: a
  // knight or hunter unasked, each day. A found wolf is always reported.
  claims: { counter: number; opening: number; clear: number; volunteer: number }
  // May open the first day with a bluff before anybody has spoken.
  eager?: true
  lies: Record<Liar, number>
  // Weight given to other players' claims, and what a defence gains with this listener.
  trust: number
  defence: number
  // Chance of following a hunch for the day instead of small clues.
  hunch: number
  // Multiply the avatar's own tastes. A negative `talk` leans away from what people say.
  weigh?: { ballots?: number; talk?: number; slips?: number }
  // Keeps the hunch in the face of ordinary clues, and says so.
  gutsy?: true
  // Finds the mere claim of a reader suspicious.
  wary?: true
  // Points out a clue before it asks anything.
  points?: true
  // Sides with somebody before it doubts anyone.
  backs?: true
  // Chance of speaking up for one that others doubt. The rest wait for two voices and rarely do.
  objects?: number
  fightsBack?: true
  follows?: true
  asks?: true
}

// Every column of chances averages what the game was balanced with: about 0.43, 0.28, 0.45 and 0.09
// for the claims, 0.13, 0.5 and 0.06 for the lies, 1 for trust, 0 for defence and 0.3 for hunches.
export const characters = {
  star: {
    name: '目立ちたがり',
    kana: 'めだちたがり',
    habit: '真っ先に名乗りたがる',
    tone: '目立つのが大好き。自信たっぷりに話す',
    claims: { counter: 0.9, opening: 0.8, clear: 0.95, volunteer: 0.35 },
    eager: true,
    lies: { werewolf: 0.2, madman: 0.85, villager: 0.1 },
    trust: 1,
    defence: 0,
    hunch: 0.3,
  },
  boaster: {
    name: 'ほら吹き',
    kana: 'ほらふき',
    habit: '村人でも、役のふりをすることがある',
    tone: '大げさに話を盛る。ただし事実は変えない',
    claims: { counter: 0.6, opening: 0.4, clear: 0.6, volunteer: 0.15 },
    eager: true,
    lies: { werewolf: 0.45, madman: 1, villager: 0.4 },
    trust: 1,
    defence: 0,
    hunch: 0.4,
  },
  honest: {
    name: '正直者',
    kana: 'しょうじきもの',
    habit: 'うそが苦手',
    tone: 'まっすぐで、思ったことをそのまま言う',
    claims: { counter: 0.6, opening: 0.35, clear: 0.7, volunteer: 0.1 },
    lies: { werewolf: 0, madman: 0.1, villager: 0 },
    trust: 1,
    defence: 0,
    hunch: 0.25,
  },
  careful: {
    name: '慎重派',
    kana: 'しんちょうは',
    habit: '名乗るのは、ぎりぎりまで待つ',
    tone: '落ち着いていて、ひかえめに言う',
    claims: { counter: 0.1, opening: 0.03, clear: 0.08, volunteer: 0 },
    lies: { werewolf: 0.04, madman: 0.2, villager: 0 },
    trust: 1,
    defence: 0,
    hunch: 0.1,
  },
  detective: {
    name: '名探偵',
    kana: 'めいたんてい',
    habit: '票と発言の食いちがいを見のがさない',
    tone: '推理を楽しみ、根拠をはっきり言う',
    claims: { counter: 0.35, opening: 0.2, clear: 0.4, volunteer: 0.03 },
    lies: { werewolf: 0.1, madman: 0.5, villager: 0 },
    trust: 0.9,
    defence: 0,
    hunch: 0,
    weigh: { ballots: 1.6, talk: 0.5, slips: 2 },
    points: true,
  },
  instinct: {
    name: '直感派',
    kana: 'ちょっかんは',
    habit: 'ピンときた人を疑う',
    tone: 'ノリと勢いで話す',
    claims: { counter: 0.45, opening: 0.4, clear: 0.6, volunteer: 0.1 },
    eager: true,
    lies: { werewolf: 0.15, madman: 0.6, villager: 0.06 },
    trust: 1,
    defence: 0,
    hunch: 0.9,
    gutsy: true,
  },
  doubter: {
    name: 'うたぐり屋',
    kana: 'うたぐりや',
    habit: '名乗りも言い訳も、なかなか信じない',
    tone: '何でもまず疑ってかかる。いじわるは言わない',
    claims: { counter: 0.3, opening: 0.15, clear: 0.3, volunteer: 0.03 },
    lies: { werewolf: 0.08, madman: 0.4, villager: 0 },
    trust: 0.5,
    defence: -0.35,
    hunch: 0.2,
    wary: true,
  },
  kind: {
    name: 'お人よし',
    kana: 'おひとよし',
    habit: '言われたことを、すぐ信じる',
    tone: 'やさしくて、相手のいいところを見つける',
    claims: { counter: 0.3, opening: 0.3, clear: 0.55, volunteer: 0.08 },
    lies: { werewolf: 0.05, madman: 0.35, villager: 0 },
    trust: 1.4,
    defence: 0.35,
    hunch: 0.3,
    backs: true,
  },
  contrary: {
    name: 'あまのじゃく',
    kana: 'あまのじゃく',
    habit: 'みんなが疑う人を、かばいたくなる',
    tone: 'ひねくれていて、わざと逆を行くのが好き',
    claims: { counter: 0.45, opening: 0.25, clear: 0.4, volunteer: 0.08 },
    eager: true,
    lies: { werewolf: 0.2, madman: 0.7, villager: 0.1 },
    trust: 1,
    defence: 0,
    hunch: 0.4,
    weigh: { talk: -0.7 },
    objects: 0.85,
  },
  fighter: {
    name: '負けずぎらい',
    kana: 'まけずぎらい',
    habit: '疑われたら、疑い返す',
    tone: '勝ち気で、言われたら言い返す',
    claims: { counter: 0.8, opening: 0.3, clear: 0.6, volunteer: 0.08 },
    eager: true,
    lies: { werewolf: 0.18, madman: 0.7, villager: 0 },
    trust: 1,
    defence: 0,
    hunch: 0.4,
    fightsBack: true,
  },
  follower: {
    name: 'ついていく派',
    kana: 'ついていくは',
    habit: '信じた人の意見に乗る',
    tone: '人なつっこくて、相手に合わせる',
    claims: { counter: 0.15, opening: 0.07, clear: 0.15, volunteer: 0.01 },
    lies: { werewolf: 0.05, madman: 0.3, villager: 0 },
    trust: 1.2,
    defence: 0,
    hunch: 0.1,
    follows: true,
  },
  listener: {
    name: '聞き上手',
    kana: 'ききじょうず',
    habit: '質問して、話を引き出す',
    tone: '相手に興味があって、話をよく聞く',
    claims: { counter: 0.15, opening: 0.05, clear: 0.1, volunteer: 0.01 },
    lies: { werewolf: 0.06, madman: 0.3, villager: 0 },
    trust: 1,
    defence: 0,
    hunch: 0.25,
    asks: true,
  },
} satisfies Record<string, Character>
export type CharacterId = keyof typeof characters
export const characterIds = Object.keys(characters) as CharacterId[]
export const characterOf = (id?: CharacterId): Character | undefined => (id ? characters[id] : undefined)

// From one shuffled deck, so that nobody shares a character before all are out.
export function dealCharacters(count: number, random: Random) {
  const dealt: CharacterId[] = []
  while (dealt.length < count) dealt.push(...shuffle([...characterIds], random))
  return dealt.slice(0, count)
}

// Games dealt before the characters have these.
export type FormerTraits = { outgoing: boolean; bold: boolean; wary: boolean; playful: boolean }
export function formerCharacter({ outgoing, bold }: FormerTraits): CharacterId {
  if (bold) return outgoing ? 'star' : 'boaster'
  return outgoing ? 'honest' : 'careful'
}

export const rates = {
  // A liar answers a rival: with the role already planned, or on the spot at a share of `lies`.
  rival: { planned: 0.85, werewolf: 1, madman: 0.55 },
  disguise: { seer: 80, medium: 20, knight: 18, hunter: 18 },
  falseWolf: 0.2,
  knightTarget: 0.1,
  fellow: 0.25,
  legacy: { falseWolf: 0.32, counter: 0.8, madman: 0.3, werewolf: 0.15, bluff: 0.22, hunch: 0.45 },
}

export type Disguise = keyof typeof rates.disguise
export const isDisguise = (role: RoleId): role is Disguise => role in rates.disguise
export function disguise(
  { lies }: Character,
  role: RoleId | null,
  roles: RoleCounts,
  random: Random,
): Disguise | undefined {
  if (role !== 'werewolf' && role !== 'madman' && role !== 'villager') return
  if (random() >= lies[role]) return
  if (role === 'villager') return roles.knight ? 'knight' : undefined
  const options = (Object.keys(rates.disguise) as Disguise[]).filter((r) => roles[r])
  let draw = random() * options.reduce((sum, r) => sum + rates.disguise[r], 0)
  for (const r of options) {
    draw -= rates.disguise[r]
    if (draw < 0) return r
  }
}
