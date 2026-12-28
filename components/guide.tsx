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
        <p>考えがちがっても、相手にやさしい言葉で話そう。</p>
        <p>本名や住所、学校、電話番号など、自分や友だちのことがわかる情報は書かないでね。</p>
        <p>AIの村人もまちがえることがあります。だれかを傷つけたり危ないことを言わせたりしないでね。</p>
        <h3>名前や会話はどこに行くの？</h3>
        <p>
          名前や会話はゲームのサーバーに送られます。AIの村人が話すために、名前や村での最近の会話をCloudflareのAIモデルに送ることがあります。
        </p>
        <p>
          最後に遊んでから6時間たつと、サーバーの部屋のデータは消えます。同じ席に戻るための合言葉と鍵はこの端末に保存されます。
        </p>
      </dialog>
    </section>
  )
}
