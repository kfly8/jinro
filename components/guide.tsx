import { ROLE_IDS } from '../shared/protocol'
import { roles } from '@/components/roles'

export function Guide() {
  return (
    <section className="guide">
      <dialog id="guide" aria-label="遊び方">
        <form method="dialog" className="row">
          <h2>遊び方</h2>
          <button>閉じる</button>
        </form>
        <p>4〜12人で遊べます。ひとりでも、空いた席にAIが入ります。</p>
        <h3>夜と朝</h3>
        <p>
          自分の役をこっそり見よう。最初の夜はだれもおそわれません。朝になると、村を去った人がわかります。
        </p>
        <h3>昼と夕方</h3>
        <p>
          話し合って、あやしい人に
          <ruby>
            投票<rt>とうひょう</rt>
          </ruby>
          。いちばん票が多い人を
          <ruby>
            追放<rt>ついほう</rt>
          </ruby>
          します。同じ票数ならもう一度。次も同じなら追放はありません。時間切れの票は自動で決まります。
        </p>
        <p>
          人狼がいなくなると村の勝ち。人狼がほかの人（妖狐をのぞく）と同じ数以上になると人狼の勝ち。おばけになっても仲間といっしょに勝てます。
        </p>
        <h2>役の図鑑</h2>
        {ROLE_IDS.map((id) => (
          <article className="roleInfo" key={id}>
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <use href={'#mark-' + id} />
            </svg>
            <div>
              <h3>
                <ruby>
                  {roles[id][0]}
                  <rt>{roles[id][1]}</rt>
                </ruby>
              </h3>
              <small>{roles[id][2]}チーム</small>
              <p>{roles[id][4]}</p>
            </div>
          </article>
        ))}
      </dialog>
      <dialog id="promise" aria-label="おやくそく">
        <form method="dialog" className="row">
          <h2>おやくそく</h2>
          <button>閉じる</button>
        </form>
        <ul>
          <li>やさしい言葉で話そう。うそをつくのは、ゲームの中だけ。</li>
          <li>
            <ruby>名字<rt>みょうじ</rt></ruby>と名前の両方、<ruby>住所<rt>じゅうしょ</rt></ruby>、学校、電話<ruby>番号<rt>ばんごう</rt></ruby>は書かないでね。友だちのことも同じだよ。
          </li>
          <li>
            「AI」の<ruby>印<rt>しるし</rt></ruby>がある村人は、コンピューターが話しているよ。まちがえることもあるよ。
          </li>
          <li>いやなことを言われたら、おうちの人に話してね。</li>
        </ul>
        <details>
          <summary>おうちの人へ</summary>
          <p>
            ニックネームと会話は、ゲームのサーバーに<ruby>保存<rt>ほぞん</rt></ruby>されます。AIの村人のセリフを作るため、ニックネームと、みんなに見える最近の会話は、CloudflareのAIモデルにも送られます。部屋のデータは、最後に遊んでから6時間で消えます。同じ<ruby>席<rt>せき</rt></ruby>に<ruby>戻<rt>もど</rt></ruby>るための<ruby>情報<rt>じょうほう</rt></ruby>は、この<ruby>端末<rt>たんまつ</rt></ruby>のブラウザーに残ります。次に遊ぶときのニックネームと顔は、このブラウザーだけで覚えています。
          </p>
        </details>
        <button className="primary">わかった</button>
      </dialog>
    </section>
  )
}
