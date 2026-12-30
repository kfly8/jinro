import { personas } from './personas'
import type { Random } from '../random'
import { namedPlayers, rolePattern } from './claims'
import type { Intent, Mind, Owed } from './mind'
import { chooseWords, fill } from './wording'

function topic(pattern: RegExp, ...lines: [string, string, string, ...string[]]) {
  return { pattern, lines }
}

// Match names as a unit before looking for words like 「白」 inside them.
export const smalltalk = {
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
  seer: topic(
    /(?:占い師|うらないし|占師)(?:さん)?(?:って|は|、)?(?:いる|いま|いな|どこ|だれ|誰|出て|名乗)/,
    '占いについて聞けたらいいね',
    '占いって気になるよね',
    '占いのこと、みんなにも聞いてみよう',
  ),
  role: topic(
    new RegExp(
      '(?:' +
        rolePattern +
        '|役職|何の役|なんの役|何者|正体)(?:さん)?(?:なの|ですか|だよね|かな|でしょ|かい|[?]|.{0,6}(?:教えて|なに|何|[?]))',
    ),
    'それはひみつ、当ててみて',
    'ふふっ、まだないしょだよ',
    'ひみつの箱にしまっておくね',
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
  thanks: topic(
    /ありがと|感謝|助か|たすか|すごい|すごっ|さすが|えらい|ナイス|上手/,
    'うれしいな、思わずにっこりしちゃう',
    'えへへ、元気が出るね',
    'そのひとことでがんばれそう',
  ),
  apology: topic(
    /ごめ|すまん|すみません|悪かった|気にしないで|ゆるして/,
    '気にしなくていいよ',
    'だいじょうぶ、続きやろう',
    'うん、またいっしょに考えようね',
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
  vote: topic(
    /@(?:さん|くん|ちゃん)?(?:に|へ)(?:一票|入れ|いれ|投票|とうひょう)|(?:投票先|票は)@/,
    '{}さんにするわけを聞いてみたいな',
    '{}さんかあ。決め手は何かな',
    '{}さんにしようと思ったんだね',
  ),
  trust: topic(
    /@[^@]*(?:信じ|しんじ|信用|味方|安心|白|人狼じゃな|怪しくな|あやしくな|狼ではな)/,
    '{}さんのどこでそう思ったの',
    '{}さんのいいところ、もっと聞きたいな',
    '{}さんのこと、そう見てるんだね',
  ),
  doubt: topic(
    /@[^@]*(?:あやし|怪し|うそ|嘘|疑|うたが|黒|人狼|おおかみ|気にな|狼っぽ)/,
    '{}さんのこと、どこがひっかかったの',
    '{}さんかあ。そう思ったわけを聞かせて',
    '{}さんのこと、もう少しみんなで考えよう',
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

export function smalltalkReply(m: Mind, owed: Owed, random: Random): Intent {
  const players = m.view.players
  const name = players.find((p) => p.id === owed.from)!.name
  const source = owed.text
  let words = source.normalize('NFKC').replace(/\s/g, '').replaceAll('@', '〇')
  const found = namedPlayers(words, players)
  for (const { start, end } of found.toReversed()) {
    words = words.slice(0, start) + '@' + words.slice(end)
  }
  const [kind, rule] = Object.entries(smalltalk).find(([, rule]) => rule.pattern.test(words))!
  const { text, wording } = chooseWords(m, 'reply/' + kind, rule.lines, random)
  // Each slotted pattern matches one marker. Count the names before it.
  const before = words.slice(0, words.search(rule.pattern))
  const index = before.match(/@/g)?.length ?? 0
  const subject = text.includes('{}') ? found[index]?.player : undefined
  const self = players.find((p) => p.id === m.view.you.id)!
  const answer = subject?.id === self.id ? text.replace('{}さん', () => personas[self.avatar].first) : text
  return {
    kind: 'reply',
    name,
    source,
    topic: fill(answer, subject?.name ?? ''),
    subject: subject?.id,
    wording,
  }
}
