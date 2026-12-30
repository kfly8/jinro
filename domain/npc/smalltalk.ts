import { personas } from './personas'
import type { Random } from '../random'
import type { PublicClaim } from '../game'
import { about, compact, namedPlayers, rolePattern } from './claims'
import type { Intent, Mind, Owed } from './mind'
import { chooseWords, fill } from './wording'

function topic(pattern: RegExp, ...lines: [string, string, string, ...string[]]) {
  return { pattern, lines }
}

// Match names as a unit before looking for words like 「白」 inside them.
export const smalltalk = {
  // Only for a role claim or a report with nothing left to ask about it.
  claim: topic(
    /^$/,
    'だいじな話だね、おぼえておくよ',
    '教えてくれて助かるよ',
    'みんなで考える手がかりがふえたね',
  ),
  // Only for somebody who voted: the slot is their own choice.
  ballot: topic(
    /(?:だれ|誰|どうして|なぜ|なんで|@|&)[^@&]*(?:に|へ)[^@&]*(?:入れた|いれた|投票した|投票しました)/,
    '前の投票では{}さんに入れたよ',
    'たしか{}さんに入れたよ。まよったなあ',
    '{}さんに入れたよ。今日はよく話を聞くね',
  ),
  believe: topic(
    /(?:だれ|誰|どの人|どっち|どちら)[^@&]*(?:信じ|しんじ|信用|信頼|味方)/,
    'まだ決めてないよ。信じたい人はいるの',
    'いっぱい話してくれる人を信じたいな',
    'むむっ、もう少し話を聞いて決めたいな',
  ),
  apology: topic(
    /ごめ|すまん|すみません|悪かった|気にしないで|ゆるして/,
    '気にしなくていいよ',
    'だいじょうぶ、続きやろう',
    'うん、またいっしょに考えようね',
  ),
  thanks: topic(
    /ありがと|感謝|助か|たすか|(?:すごい|すごっ|さすが|えらい|ナイス|上手)(?!.*(?:怪し|あやし|疑|うそ|嘘))/,
    'うれしいな、思わずにっこりしちゃう',
    'えへへ、元気が出るね',
    'そのひとことでがんばれそう',
  ),
  // Only once somebody has claimed it.
  found: topic(
    /(?:占い師|うらないし|占師)(?:さん)?(?:って|は|、)?(?:いる|いま|いな|どこ|だれ|誰|出て|名乗)/,
    'もう名乗った人がいるよね',
    '名乗った人の話をよく聞いてみよう',
    'もう出てきてるよ。話を聞こう',
  ),
  seer: topic(
    /(?:占い師|うらないし|占師)(?:さん)?(?:って|は|、)?(?:いる|いま|いな|どこ|だれ|誰|出て|名乗)/,
    '占いについて聞けたらいいね',
    '占いって気になるよね',
    '占いのこと、みんなにも聞いてみよう',
  ),
  role: topic(
    new RegExp(
      // 「ゲンは人狼？」 asks about somebody else.
      '(?<!@.{0,6})(?:' +
        rolePattern +
        '|役職|何の役|なんの役|何者|正体)(?:さん)?(?:なの|ですか|だよね|かな|でしょ|かい|[?]|.{0,6}(?:教えて|なに|何|[?]))',
    ),
    'それはひみつ、当ててみて',
    'ふふっ、まだないしょだよ',
    'ひみつの箱にしまっておくね',
  ),
  vote: topic(
    /[@&](?:さん|くん|ちゃん)?(?:に|へ)(?:一票|入れ|いれ|投票|とうひょう)|(?:投票先|票は)[@&]/,
    '{}さんにするわけを聞いてみたいな',
    '{}さんかあ。決め手は何かな',
    '{}さんにしようと思ったんだね',
  ),
  trust: topic(
    /[@&][^@&]*(?:信じ(?!られな|てな|ない)|しんじ|信用(?!でき)|味方|安心|白|人狼じゃな|怪しくな|あやしくな|狼ではな)/,
    '{}さんのどこでそう思ったの',
    '{}さんのいいところ、もっと聞きたいな',
    '{}さんのこと、そう見てるんだね',
  ),
  doubt: topic(
    /[@&][^@&]*(?:あやし|怪し|うそ|嘘|疑|うたが|黒|人狼|おおかみ|気にな|狼っぽ|信じられな|信用でき)/,
    '{}さんのこと、どこがひっかかったの',
    '{}さんかあ。そう思ったわけを聞かせて',
    '{}さんのこと、もう少しみんなで考えよう',
  ),
  accused: topic(
    /(?:おまえ|お前|きみ|君|あなた|あんた)[^@&]*(?:怪し|あやし|人狼|狼|うそ|嘘|疑)/,
    'わわっ、どこを見てそう思ったの',
    'ドキッとしたよ。話を聞いてほしいな',
    'そう来たか。ちゃんと話そうよ',
  ),
  greeting: topic(
    /おはよ|おはー|おっは|こんにちは|こんにちわ|こんばんは|やっほ|よろしく|はじめまして|こんちは|やあ/,
    'やっほー、いっしょに遊ぼう',
    '会えてうれしいな',
    'いっしょに楽しもうね',
  ),
  night: topic(
    /物音|足音|遠ぼえ|遠吠え|鳴き声|夜.*(?:音|聞|きこ|見|みえ|いた|動)|(?:音|声).*(?:した|聞|きこ)/,
    'どのへんからだろう',
    'それ、もう少しくわしく聞きたいな',
    '何だったのか気になるね',
  ),
  fear: topic(
    /こわ|怖|恐い|びくびく|ドキドキ|どきどき|こえー|不安|びび/,
    'いっしょにいれば心強いよ',
    '深呼吸しよ、すー、はー',
    '手をつないでいようか',
  ),
  silent: topic(
    /(?:なんで|なぜ|どうして).*(?:黙|だま|話|しゃべ|喋|静か|しずか|無口)|黙ってるの|だまってるの|しゃべってよ|話してよ|話さないの/,
    '考えてたら口が止まっちゃった',
    '聞くのに夢中だったよ',
    '声をかけてくれてうれしいな。話そう',
  ),
  quiet: topic(
    /静か|しずか|しーん|シーン|だんまり|(?:誰も|だれも|みんな)(?:話|しゃべ|喋|黙|だま|無言)/,
    'じゃあ声を出してみよう、やっほー',
    'みんなでひとことずつ話そうよ',
    'ちょっとおしゃべりしようか',
  ),
  denial: topic(
    /^(?:人狼)?じゃない|やってな|信じて(?!る|い)|しんじて(?!る|い)|(?:ぼく|僕|私|わたし|おれ|俺)[^@]*(?:違う|ちがう|じゃない|じゃなかった)/,
    'ちゃんと聞いてるよ。ゆっくり話してね',
    'うん、決めつけずに聞くよ',
    'わかった、もう少し話を聞かせて',
  ),
  laughter: topic(
    /ははは|ハハハ|あはは|ふふ|へへ|笑|[wW]{2,}|草$/,
    'つられて笑っちゃうよ',
    '笑いがうつった、ふふっ',
    'ほっぺがゆるんじゃう',
  ),
  rest: topic(
    /おなか|お腹|腹へ|腹減|はらへ|食べ|たべたい|おやつ|ねむ|眠|寝たい/,
    'ちょっとひと休みしたくなるね',
    '背のびしてみよっか',
    'あとでのんびりおやつにしよう',
  ),
  unsure: topic(
    /わかん|わから|分かん|分から|迷っ|決められ|決まら|むずかし|難し/,
    'いっしょにひとつずつ考えよう',
    'あせらなくていいよ',
    'まずはみんなの声を聞いてみようか',
  ),
  disagree: topic(
    /ちがう|違う|反対|そうは思わ|そうかな|ちがいま/,
    'どこがひっかかったのかな',
    '別の見方も聞いてみたいな',
    'そっか、もう一度考えてみるね',
  ),
  why: topic(
    /どうして|なぜ|なんで|理由|わけを/,
    '理由って大事だよね。どこから話そうか',
    'どのへんが気になったの',
    'うまく言えるかな。ちょっと整理するね',
  ),
  plan: topic(
    /作戦|さくせん|相談|計画|考えよう|どうしよう|どうする|力を合わ/,
    'まずはひとりずつ気づいたことを言おう',
    '二人ずつ組んで質問し合うのはどう',
    'みんなでヒントを出し合おうよ',
  ),
  question: topic(
    /[?]|かなぁ?$|教えて|聞かせて|なの$|ですか$/,
    'うーん、みんなはどうかな',
    'むむっ、ちょっと考えさせて',
    '逆にどう思ってるのか聞きたいな',
  ),
  statement: topic(
    /.*/,
    'うんうん、続きも聞きたいな',
    'そっか、ちょっと考えてみるね',
    '聞いてるよ。ほかのみんなはどうかな',
  ),
}

type Kind = keyof typeof smalltalk
// Hide the names, so that a word inside one means nothing: & is the speaker's own.
function masked(text: string, players: Mind['view']['players'], self: string) {
  let words = compact(text).replace(/[@&]/g, '〇')
  const found = namedPlayers(words, players)
  for (const { player, start, end } of found.toReversed())
    words = words.slice(0, start) + (player.id === self ? '&' : '@') + words.slice(end)
  return { words, found }
}
export function ownBallot(m: Mind) {
  return m.view.lastVote?.votes.find((v) => v.from === m.view.you.id && !v.random)?.to
}
function kindOf(m: Mind, words: string, claimed: boolean) {
  if (claimed) return 'claim'
  const kinds = Object.keys(smalltalk) as Kind[]
  const usable: Partial<Record<Kind, boolean>> = {
    ballot: !!ownBallot(m),
    found: m.claims.some((c) => c.role === 'seer'),
  }
  return kinds.find((k) => (usable[k] ?? true) && smalltalk[k].pattern.test(words))!
}

export const daydream = 'ごめん、ぼーっとしてた！'
const casual = new Set<Kind>([
  'apology',
  'thanks',
  'greeting',
  'night',
  'fear',
  'quiet',
  'laughter',
  'rest',
  'unsure',
  'plan',
  'statement',
  'question',
])
function canDaydream(m: Mind, kind: Kind, words: string) {
  if (!m.traits?.careless || m.daydreamed || !casual.has(kind)) return false
  return !/[@&]|占|うらな|霊媒|れいばい|結果|黒|白|くろ|しろ|騎士|ハンター|村人|狂人|調べ|狼|おおかみ|じんろう|怪し|あやし|疑|うたが|うそ|嘘|票|追放|名乗/.test(
    words,
  )
}
export function smalltalkReply(m: Mind, owed: Owed, random: Random, claim?: PublicClaim): Intent {
  const players = m.view.players
  const self = players.find((p) => p.id === m.view.you.id)!
  const { words, found } = masked(owed.text, players, self.id)
  const kind = kindOf(m, words, !!claim)
  const { pattern, lines } = smalltalk[kind]
  const { text, wording } = chooseWords(m, 'reply/' + kind, lines, random)
  // Each slotted pattern matches one marker. Count the names before it.
  const index = words.slice(0, words.search(pattern)).match(/[@&]/g)?.length ?? 0
  const named = kind === 'ballot' ? players.find((p) => p.id === ownBallot(m)) : found[index]?.player
  const subject = text.includes('{}') ? named : undefined
  const answer = subject?.id === self.id ? text.replace('{}さん', () => personas[self.avatar].first) : text
  return {
    kind: 'reply',
    ...(canDaydream(m, kind, words) && { daydream: true }),
    name: players.find((p) => p.id === owed.from)!.name,
    source: owed.text,
    topic: fill(answer, subject?.name ?? ''),
    subject: subject?.id,
    about: claim && about(claim),
    wording,
  }
}
