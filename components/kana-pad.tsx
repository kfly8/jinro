'use client'
import { createEffect, onCleanup } from '@barefootjs/client'
import { columns, type Key } from '../client/kana'
import { bindKeys } from '../client/kana-keys'
import { setTyping } from '../client/viewport'

type PadProps = {
  open: boolean
  choices: string[]
  pending: boolean
  unmatched: boolean
  press: (key: Key) => void
  take: (value: string) => void
  standard: () => void
  close: () => void
}

export function KanaPad({ open, choices, pending, unmatched, press, take, standard, close }: PadProps) {
  createEffect(() => {
    if (!open) return
    const tray = document.getElementById('kana-pad')!
    const release = bindKeys(tray, press)
    setTyping('kana', true)
    const log = document.getElementById('log')
    if (log) log.scrollTop = log.scrollHeight
    onCleanup(() => {
      release()
      setTyping('kana', false)
    })
  })
  return (
    <div id="kana-pad" hidden={!open}>
      <div className="kana-options">
        <div id="kana-list" aria-label="候補">
          {choices.map((word, i) => (
            <button
              type="button"
              key={word}
              className={pending && i === 0 ? 'accent' : ''}
              onClick={() => take(word)}
            >
              {word}
            </button>
          ))}
          {unmatched && <p>合う言葉がありません。キーを上にすべらせると1字ずつ打てます。</p>}
        </div>
        <button className="kana-swap" type="button" aria-label="標準のキーボードにする" onClick={standard}>
          <svg
            viewBox="0 0 26 20"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <rect x="1" y="2" width="24" height="16" rx="3" />
            <path d="M6 7h.1M11 7h.1M15.5 7h.1M20 7h.1M8 13h10" />
          </svg>
        </button>
        <button type="button" aria-label="キーボードを閉じる" onClick={close}>
          閉じる
        </button>
      </div>
      <div className="kana-keys">
        {Object.keys(columns).map((row) => (
          <button key={row} type="button" aria-label={row + '行'}>
            {row}
          </button>
        ))}
      </div>
      <div className="kana-popup" hidden aria-hidden="true"></div>
    </div>
  )
}
