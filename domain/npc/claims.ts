import type { GamePlayer, PublicClaim, RoleId } from '../game'
import type { Turn } from './mind'

const aliases: Record<RoleId, string> = {
  seer: '占い師|占師|うらないし',
  medium: '霊媒師|霊能者|霊能力者|霊媒|れいばいし',
  knight: '騎士|きし|狩人|かりうど|ナイト',
  hunter: 'ハンター|はんたー',
  villager: '村人|むらびと|市民',
  werewolf: '人狼|狼|おおかみ|じんろう',
  madman: '狂人|きょうじん',
  jester: 'てるてる坊主|てるてるぼうず',
  fox: '妖狐|ようこ',
  nekomata: '猫又|ねこまた',
}
const roles = new Map(
  (Object.keys(aliases) as RoleId[]).flatMap((role) =>
    aliases[role].split('|').map((word) => [word, role] as const),
  ),
)
export const rolePattern = '(?:' + [...roles.keys()].join('|') + '|占い(?=CO))'
const first =
  '(?:わたくし|私|わたし|あたし|あたしゃ|僕|ぼく|俺|おれ|おら|自分|わし|うち|本官|ワガハイ|オイラ|アタイ|アタシ|ボク|オレ|ワタシ)'
const end =
  '(?:でしたよ?|です[よぅわぞ]?|だ(?:よ|ぜ|ぞ|べ|にゃ|ワン)?|なんだよ?|なんですよ?|なの(?:だ|よ)?|な(?=ので|のに)|じゃ[よぞ]?(?![、,]?な[いか])|であります|っす|やねん|やで|だもん|やってます|をやってます|を名乗ります|として(?:言う|言います)?|CO)'
const boundary = '(?=$|[、,♪]|けど|から|ので|のに|だから)'
const statement = new RegExp(
  '^' +
    first +
    '(?:の役職|の役)?(?:は|が|も|って|こそ|ね)?[、,]?(?:実は|本物の|ただの)?(' +
    rolePattern +
    ')' +
    end +
    '?' +
    boundary,
  'i',
)
const inverse = new RegExp('^(?:本物の)?(' + rolePattern + ')は' + first + end + '?' + boundary, 'i')
const bare = new RegExp(
  '^(?:ただの)?(?:役職は(' + rolePattern + ')' + end + '?|(' + rolePattern + ')' + end + ')' + boundary,
  'i',
)
const hiragana = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96))
export const compact = (s: string) => s.normalize('NFKC').replace(/\s/g, '')
// Children draw out and cut off their endings: 「占い師だよー」「占い師だよ〜ん」「占い師だよっ」.
// Words in quotation marks belong to whoever is quoted.
const plain = (s: string) =>
  compact(s)
    .replace(/「[^」]*」|『[^』]*』|"[^"]*"/g, '…')
    .replace(/(?<=[よねぞぜなだすわのさ])[ー〜~…っ]+ん?(?=$|[。.!?、,])/g, '')
const opening =
  /^(?:(?:実は|じつは|えっと|あの|ねえ|みんな|はい|本当は|もう|[、,])+|(?:いや|いえ|違うよ?|ちがうよ?|え[ー〜]*|うん|じゃあ|それなら|あのね|ごめん|[^、,。]{1,8}(?:さん|くん|ちゃん))[、,]|じゃあ)/
const withdrawn =
  /取り消|とりけ|撤回|やっぱり?(?:なし|違|ちが)|なんちゃって|冗談|じょうだん|(?:^|[。.!?、,])(?:うそ|ウソ|嘘)(?:だよ|です|だ)?(?=$|[。.!?、,])/
const excluded = /[?「」『』"]|って(?:言|いっ)|と言って|もし|だと思|かも|だったら|だとおも/
const called = /^[^、,。]{1,8}(?:さん|くん|ちゃん)[、,]/
// Only what follows a retraction still counts.
function standing(text: string) {
  let s = plain(text)
  for (let match = withdrawn.exec(s); match; match = withdrawn.exec(s))
    s = s.slice(match.index + match[0].length)
  return s
}
function roleOf(word: string) {
  return word === '占い' ? 'seer' : roles.get(word)
}
function clause(sentence: string) {
  if (excluded.test(sentence)) return
  let s = sentence
  while (opening.test(s)) s = s.replace(opening, '')
  const self = statement.exec(s) ?? inverse.exec(s)
  if (self) return roleOf(self[1])
  // 「モカさん、村人だよ」 may speak about the one being called.
  const match = called.test(sentence) ? null : bare.exec(s)
  if (match) {
    const role = roleOf(match[1] ?? match[2])
    if (role !== 'werewolf') return role
  }
}
export function statedRole(text: string): RoleId | undefined {
  const s = standing(text)
  for (const sentence of s.replace(/[!.]+\?/g, '?').split(/[。.!]|(?<=\?)/)) {
    const role = clause(sentence)
    if (role) return role
  }
}

type Player = Pick<GamePlayer, 'id' | 'name' | 'alive'>
type Context = {
  players: Player[]
  claim?: RoleId | null
  asked?: Pick<Turn, 'topic' | 'subject'>
  // Something else was said since that question.
  stale?: boolean
  // What the speaker said just before: 「モカさんを占ったよ」, then 「人狼じゃなかった」.
  previous?: string
}
type Claim = Pick<PublicClaim, 'role' | 'result'>
export function namedPlayers<P extends Player>(text: string, players: P[]) {
  const s = compact(text)
  const roster = players
    .map((p) => ({ p, name: compact(p.name) }))
    .filter((x) => x.name)
    .sort((a, b) => b.name.length - a.name.length)
  const found: { player: P; start: number; end: number }[] = []
  for (let i = 0; i < s.length; i++) {
    // 「みけさん」 is ミケ. Without an honorific, 「うた」 is also the start of 「うたがう」.
    const match = roster.find(
      (x) =>
        s.startsWith(x.name, i) ||
        (hiragana(s).startsWith(hiragana(x.name), i) &&
          /^(?:さん|くん|ちゃん)/.test(s.slice(i + x.name.length))),
    )
    if (!match) continue
    const end = i + match.name.length
    found.push({ player: match.p, start: i, end })
    i = end - 1
  }
  return found
}
const uncertain =
  /[?「」『』"]|思う|おもう|かも|たぶん|多分|っぽい|なら|たい|もし|だろう|かな|らしい|って言|占う|調べる|占います|占って(?:ね|よ|ください|くれ.*|ほしい.*)?$/
const outcome =
  /^(?:結果は?|占い結果は?|霊媒結果は?)?(人狼|じんろう|狼|おおかみ|白|黒|シロ|クロ)(じゃない|じゃなかった|ではない|ではなかった|ではありません(?:でした)?|じゃありません(?:でした)?)?(?:だった|でした|です|だ)?[よねぞぜ]?$/
const read =
  /^(?:さん|くん|ちゃん)?(?:は|が|も|を|の|って)?(?:占った|占いました|占って|調べた|調べました|調べて|見たら|霊媒した)(?:ら|よ|けど|結果は?|ところ)?/
const cleared = /^(?:違|ちが)(?:った|いました|うよ?)[よねぞ]?$|^大丈夫(?:だった|でした)?[よねぞ]?$/
const tidy = (s: string) =>
  s
    .replace(read, '')
    .replace(/^(?:さん|くん|ちゃん)?(?:は|が|も|の|って)?(?:占いで(?:は)?)?/, '')
    .replace(/と(?:出た|でた|出ました)[よねぞ]?$/, '')
const named = /^(?:さん|くん|ちゃん)?(?:だよ?|です)?$/
// An action or a bare answer names whom the next words are about.
function introduces(tail: string, answering: boolean) {
  return tail.match(read)?.[0] === tail || (answering && named.test(tail))
}
function verdict(words: string, expected: boolean) {
  const result = outcome.exec(words)
  // 「白じゃない」 is a wolf.
  if (result) return /白|シロ/.test(result[1]) === !!result[2]
  // 「ちがったよ」 needs a question or an action it can belong to.
  if (expected && cleared.test(words)) return false
}
function partsOf(text: string, players: Player[], declared: boolean) {
  const parts = text.split(/[。.!、,]+/).filter(Boolean)
  const several = new Set(namedPlayers(text, players).map((x) => x.player.id)).size > 1
  if (declared || !several) return parts
  // 「モカを占ったら白だった。ゲンは人狼だよ」: only the first is a reading.
  return parts.filter((part) => reported.test(part) || !namedPlayers(part, players).length)
}
function readable(target: Player | undefined, found: number, speaker: string, role: Reader) {
  return !!target && found < 2 && target.id !== speaker && (role === 'seer' || !target.alive)
}
function readings(
  text: string,
  speaker: string,
  { players, asked, stale }: Context,
  role: Reader,
  subject?: Player,
  declared = false,
) {
  const claims: Claim[] = []
  let last = subject
  for (const part of partsOf(text, players, declared)) {
    const found = namedPlayers(part, players)
    const target = found.length ? found[0].player : last
    last = undefined
    if (!target || !readable(target, found.length, speaker, role)) continue
    const tail = found.length ? part.slice(found[0].end) : part
    if (introduces(tail, asked?.topic === 'reading' || /占ったのは/.test(part))) {
      last = target
      continue
    }
    const isWolf = verdict(tidy(tail), target === subject && !stale)
    if (isWolf !== undefined) claims.push({ role, result: { playerId: target.id, isWolf } })
  }
  return { claims, last }
}
function ambiguous(text: string, players: Player[]) {
  const mentions = namedPlayers(text, players)
  if (mentions.length < 2) return false
  return mentions.some(({ end }) => /^(?:さん|ちゃん|くん)?(?:と|や|[、,])/.test(text.slice(end)))
}
type Reader = 'seer' | 'medium'
function readerOf(text: string, role?: RoleId | null): Reader | undefined {
  if (role === 'seer' || role === 'medium') return role
  // Telling a reading says which role one has.
  if (!role && /占っ[たて]|占いました/.test(text)) return 'seer'
}
function subjectOf(speaker: string, context: Context, role: Reader, previous: string) {
  const { asked, players } = context
  const named = readings(previous, speaker, context, role).last
  return named ?? (asked?.topic === 'outcome' ? players.find((p) => p.id === asked.subject) : undefined)
}
// 「モカは黒。今夜はゲンを占う」 has a plan beside the reading; 「モカは黒。たぶん」 is a guess.
function settled(text: string, players: Player[]) {
  const sentences = text.split(/[。.!]+|(?<=\?)/)
  const doubtful = sentences.filter((s) => uncertain.test(s))
  // Asking everybody what they think does not make the reading a guess.
  if (
    doubtful.some(
      (s) => !namedPlayers(s, players).length && !/みんな|どう(?:思|おも|する)|だれ|誰|占う|信じ/.test(s),
    )
  )
    return ''
  return sentences.filter((s) => !uncertain.test(s)).join('。')
}
// 「モカが占った結果」 is somebody else's reading.
function secondhand(text: string, players: Player[]) {
  return namedPlayers(text, players).some(({ end }) =>
    /^(?:さん|くん|ちゃん)?(?:が(?:占(?!い)|調べ|見た)|の(?:占っ|調べた)|に占って)/.test(text.slice(end)),
  )
}
const reported =
  /占|結果|調べ|霊媒|白|黒|(?:人狼|狼)(?:だった|でした|じゃなかった|ではなかった|ではありませんでした)/
export function statedClaims(text: string, speaker: string, context: Context): Claim[] {
  const s = standing(text)
  const stated = statedRole(s)
  const known = stated ?? context.claim
  const certain = settled(s, context.players)
  const before = standing(context.previous ?? '')
  const previous = secondhand(before, context.players) ? '' : settled(before, context.players)
  const role = readerOf(certain, known) ?? readerOf(previous, known)
  if (role && certain && !ambiguous(certain, context.players) && !secondhand(s, context.players)) {
    const subject = subjectOf(speaker, context, role, previous)
    if (stated || subject || reported.test(certain) || context.asked?.topic === 'reading') {
      const { claims } = readings(certain, speaker, context, role, subject, !!stated)
      if (claims.length) return claims
    }
  }
  return stated ? [{ role: stated }] : []
}

export function about(c: PublicClaim) {
  return JSON.stringify([c.from, c.day, c.role, c.result?.playerId, c.result?.isWolf])
}
export function latest(claims: PublicClaim[], day: number) {
  const bySpeaker = new Map<string, PublicClaim>()
  for (const c of claims.toReversed()) if (c.day === day && !bySpeaker.has(c.from)) bySpeaker.set(c.from, c)
  return [...bySpeaker.values()]
}

const plans: Partial<Record<RoleId, [Turn['topic'], RegExp][]>> = {
  seer: [
    ['reading', /占った|占いました/],
    ['next', /占う|占いたい|占おう|占います/],
  ],
  knight: [['guard', /守|まも/]],
  hunter: [['aim', /ねら|狙|道連れ|撃/]],
}
export const declines = /守った|守りました|まもった|(?:守|まも|ねら|狙|占|撃)[らわた]*な[いかく]/
/** What a claimant tells without being asked: 「アオをねらうよ」. */
export function volunteered(text: string, speaker: string, claims: PublicClaim[], day: number) {
  const claim = latest(claims, day).find((c) => c.from === speaker)
  if (!claim || /[?？]/.test(text) || declines.test(text)) return
  for (const sentence of text.split(/[。.!！]/)) {
    const topic = plans[claim.role]?.find(([, pattern]) => pattern.test(sentence))?.[0]
    // The result of that reading is known already.
    if (topic && !(topic === 'reading' && claim.result)) return { topic, about: about(claim), text: sentence }
  }
}
export function onlyOther(text: string, speaker: string, players: Player[]) {
  const found = namedPlayers(text, players)
  return found.length === 1 && found[0].player.id !== speaker ? found[0].player.id : undefined
}
