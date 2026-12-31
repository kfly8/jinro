'use client'
import { createSignal, onMount } from '@barefootjs/client'
import { watchInstall, type InstallWay } from '../client/install'
import { closeDialog, openDialog } from '@/components/dialogs'

export function Install() {
  const [way, setWay] = createSignal<InstallWay>('')
  let ask = async () => {}
  onMount(() => {
    ask = watchInstall(setWay)
  })
  const press = () => {
    if (way() === 'guide') openDialog('install')
    else void ask()
  }
  return (
    <div className="install" hidden={!way()}>
      <button type="button" onClick={press}>
        <img src="/icon-192.png" alt="" width="40" height="40" />
        <span>
          ホーム画面に追加
          <small>アプリみたいに、すぐ開けるよ</small>
        </span>
      </button>
      <dialog id="install" aria-labelledby="install-title">
        <div className="row">
          <h2 id="install-title">ホーム画面に追加</h2>
          <button type="button" onClick={() => closeDialog('install')}>
            閉じる
          </button>
        </div>
        <ol>
          <li>
            画面のはしの
            <svg className="share" viewBox="0 0 24 24" role="img" aria-label="共有ボタン">
              <path d="M8 9H5v12h14V9h-3M12 15V3M8 6.5 12 2.5l4 4" />
            </svg>
            を押す。見つからないときは「…」を押して「共有」をえらぶ。
          </li>
          <li>
            「ホーム画面に追加」をえらぶ。見つからないときは「その他」か下向きの矢印を押して、下のほうをさがしてね。
          </li>
          <li>「追加」を押す。</li>
        </ol>
        <p className="note">
          LINEなどの中で開いているときは、先にSafariで開いてね。追加したあとは、名前と顔をもう一度えらんでね。
        </p>
      </dialog>
    </div>
  )
}
