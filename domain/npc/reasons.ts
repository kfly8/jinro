import { chooseWords, fill, identify, phrase } from './wording'
import type { Mind } from './mind'
import type { Random } from '../random'

const ballot = /票|入れ/
const otherBallotClue = /霊媒|占い|夜に|夜の退場|言った|言うた|話した|通り|どおり|候補と違|信じた|勘|直感/
const black = /(?:人狼|黒)(?!じゃな|ではな|でな|じゃあり|ではあり)/
const white = /白(?!じゃな|ではな|でな)|人狼(?:じゃ|では|で)(?:な|ありませ)/
const mismatch = /違|ちが|ずれ|合わ|逆|食い違/
const talk = /疑われ(?!て(?:い)?な)|うたがわれ(?!て(?:い)?な)|名前が(?:挙|あ)が|名前が出|疑う声/
const seer = /占|うらな/
const medium = /霊媒/
const rival = /ふたり|二人|２人|2人|何人|複数|ほかにも|対抗/
const feeling = /勘|直感|カン|かんだけ|なんとなく|気がする/
// @ marks the mention being checked. A future vote is not a past ballot.
const reader = /@さんの(?:占い|結果)/
const recipient = /@さん(?:に|へ)(?:の?票|投票(?!する)|入れ(?:た|てた|てい|まし))|@さんを(?:選ん|えらん|投票)/
const trusted = /@さんに(?:黒|人狼)|(?:信じた|信用した)@さん/
const doubter = /@さん(?:も|が)(?:疑|うたが|怪しん|あやしん)/
export const reasons = {
  gut: phrase([feeling], 'ただの勘', 'ただの直感', /相手の|理由が勘/),
  accuserGut: phrase([feeling, /相手|疑った|向こう/], '相手の理由はただの勘だった', '向こうも勘で疑っただけ'),
  conflict: phrase(
    [/同じ|一人/, /結果|答え/, mismatch],
    '同じ人にちがう結果を出した',
    '同じ人なのに結果が合わない',
  ),
  rivals: phrase([/占い師|霊媒師/, rival], '{}がふたり以上いる', '{}が何人もいる'),
  result: phrase(
    [/占い|霊媒/, /結果|答え/],
    '{}の結果が気になる',
    '{}の出した答えが引っかかる',
    /合わ|ちが|違|人狼|黒|白/,
  ),
  claimed: phrase(
    [/占い師|霊媒師/, /名乗|なのっ|宣言/],
    '{}と名乗ったのが気になる',
    '{}の宣言が引っかかる',
    rival,
  ),
  declared: phrase([/占い師|霊媒師/, /名乗|なのっ|宣言/], '{}と名乗った', '{}だと宣言した'),
  mediumConflict: phrase([medium, /結果|答え/, mismatch], '霊媒師の結果と合わない', '霊媒師の答えとちがう'),
  seerWolf: phrase([seer, black], '占い師に人狼と言われた', '占いで人狼と出た', white),
  namedWolf: phrase(
    [/占|うらな|結果/, black],
    '{}さんの占いで人狼と出た',
    '{}さんの占いでは人狼だった',
    white,
    reader,
  ),
  ownWolf: phrase([black, /占|伝え|知らせ|報告/], '占いで人狼と伝えたから', '占いで人狼だと知らせた', white),
  seerClear: phrase([seer, white], '占い師に人狼じゃないと言われた', '占いでは人狼じゃないと出た'),
  namedClear: phrase(
    [/占|うらな|結果/, white],
    '{}さんの占いで人狼じゃないと出た',
    '{}さんの占いでは人狼じゃなかった',
    undefined,
    reader,
  ),
  mediumWolf: phrase(
    [medium, black],
    '霊媒師に人狼と言われた',
    '霊媒師によると人狼だった',
    /入れた|投票した/,
  ),
  mediumClear: phrase(
    [medium, white],
    '霊媒師に人狼じゃないと言われた',
    '霊媒師によると人狼じゃなかった',
    /入れた|投票した/,
  ),
  exileWolf: phrase(
    [medium, black, ballot],
    '霊媒師が人狼と言った人に投票した',
    '霊媒師が人狼と見た人に入れた',
    white,
  ),
  exileClear: phrase(
    [medium, white, ballot],
    '霊媒師が人狼じゃないと言った人に投票した',
    '霊媒師が人狼じゃないと見た人に入れた',
  ),
  ballot: phrase([ballot], '{}の投票が気になる', '{}の票が引っかかる', otherBallotClue),
  // The voter chose the speaker, who would never call itself by its name.
  votedMe: phrase(
    [
      ballot,
      /入れられ|投票され|票が来|入れてき|(?:自分|わたし|私|わし|ぼく|僕|ボク|あたし|あたしゃ|わたくし|アタシ|オイラ|お[れら]|うち|アタイ|本官|ワガハイ|こっち)[にへ]/,
    ],
    '{}自分に入れられた',
    '{}自分に票が来た',
    /霊媒|占い|夜に|候補と違|勘|直感|ありがとう/,
  ),
  doubtedMe: phrase(
    [
      /(?:自分|わたし|私|わし|ぼく|僕|ボク|あたし|あたしゃ|わたくし|アタシ|オイラ|お[れら]|うち|アタイ|本官|ワガハイ|こっち)(?:のこと)?を?(?:人狼だ?と?)?(?:疑|うたが|人狼)|(?:疑|うたが)(?:ってき|われ)/,
    ],
    '自分を疑ってきた',
    '自分を人狼だと疑った',
    /入れた|投票した|票が|霊媒|占い/,
  ),
  night: phrase([ballot, /夜/, /いなく|退場|消え/], '夜にいなくなった人に投票した', '夜に退場した人に入れた'),
  mismatch: phrase(
    [ballot, /言|話|発言|候補|宣言/, mismatch],
    '言ったことと投票がちがう',
    '話した候補と票が合わない',
  ),
  consistent: phrase([ballot, /通り|どおり|同じ|一致/], '言った通りに投票した', '話した候補と同じ人に入れた'),
  unanswered: phrase(
    [/質問|聞かれ/, /答え|返事/, /な[いかく]|まだ|なし/],
    '質問に答えていない',
    '聞かれたことにまだ返事がない',
  ),
  trustWolf: phrase([/信じ|信用/, black], '信じた人が人狼と言われた', '信用した人に人狼が出た', white),
  discussion: phrase([talk], '話し合いで疑われている', '話し合いで疑う声が出た'),
  doubter: phrase(
    [/疑って|うたがって|怪しん|あやしん|疑う/],
    '{}さんも疑っている',
    '{}さんも怪しんでいる',
    undefined,
    doubter,
  ),
  trust: phrase([/信じ|信用/, /人|声/], '信じる人がいる', '信用する人もいる'),
  silence: phrase(
    [/話してな|話していな|発言がな|声を聞いていな|無言/],
    '今日はまだ話していない',
    '今日はまだ発言がない',
  ),
  others: phrase([/ほか|他|別の/, /疑|怪し/], 'ほかにも疑う人がいる', '別の人も怪しんでいる'),
  namedNight: phrase(
    [ballot, /夜/, /いなく|退場/],
    '夜に退場した{}さんに投票した',
    '夜にいなくなった{}さんに入れた',
    undefined,
    recipient,
  ),
  namedExileWolf: phrase(
    [medium, ballot, black],
    '霊媒師が人狼と見た{}さんに投票した',
    '霊媒師が人狼とした{}さんに入れた',
    white,
    recipient,
  ),
  namedExileClear: phrase(
    [medium, ballot, white],
    '霊媒師が人狼じゃないと見た{}さんに投票した',
    '霊媒師が人狼じゃないとした{}さんに入れた',
    undefined,
    recipient,
  ),
  namedConsistent: phrase(
    [ballot, /通り|どおり/],
    '言った通り{}さんに投票した',
    '予告どおり{}さんに入れた',
    undefined,
    recipient,
  ),
  namedMismatch: phrase(
    [ballot, /言|候補|話/, mismatch],
    '言ったのと違って{}さんに入れた',
    '候補と違う{}さんに投票した',
    undefined,
    recipient,
  ),
  namedTrustWolf: phrase(
    [/信じ|信用/, black],
    '信じた{}さんに人狼が出た',
    '信用した{}さんに人狼の報告が出た',
    white,
    trusted,
  ),
  voteGut: phrase([feeling], '勘で選んだ', '直感で決めた'),
  undecided: phrase([/迷|悩/, /決め手/], 'まだ決め手がなくて迷った', '決め手がなくて悩んだ'),
}
export type ReasonKind = keyof typeof reasons
export function fact(kind: ReasonKind, slot = '') {
  return { kind, reason: fill(reasons[kind].lines[0], slot) }
}
export type Fact = ReturnType<typeof fact>
export function named(m: Mind, id: string | undefined, kind: ReasonKind, short: Fact) {
  const name = m.view.players.find((p) => p.id === id)?.name
  if (!name || id === m.view.you.id || reasons[kind].lines.some((line) => [...fill(line, name)].length > 24))
    return short
  return fact(kind, name)
}
// Older saved turns used shorthand for readings. Translate templates only, never player names.
const shorthand = (line: string) =>
  line
    .replace('によると人狼じゃなかった', 'によると白だった')
    .replace('人狼じゃない', '白')
    .replace('人狼', '黒')
const previousReasons = { ...reasons }
for (const kind of Object.keys(reasons) as ReasonKind[])
  previousReasons[kind] = { ...reasons[kind], lines: reasons[kind].lines.map(shorthand) }
export function reasonOf(text?: string) {
  return text ? (identify(reasons, text) ?? identify(previousReasons, text)) : undefined
}
export function reasonWords(
  m: Mind,
  why: string,
  random: Random,
  extra: string[] = [],
): { text: string; reasonKind?: ReasonKind; wording?: string } {
  const parsed = reasonOf(why)
  if (!parsed) return { text: why }
  const { kind, slot } = parsed
  const lines = reasons[kind].lines.map((line) => fill(line, slot)).filter((line) => [...line].length <= 24)
  return { reasonKind: kind, ...chooseWords(m, 'reason/' + kind, lines, random, extra) }
}
