'use client'
import { createEffect, onCleanup } from '@barefootjs/client'
import { rows, type Key, type Mark } from '../client/kana'
import { bindKeys } from '../client/kana-keys'
import { setTyping } from '../client/viewport'

type PadProps = {
  open: boolean
  choices: string[]
  pending: boolean
  unmatched: boolean
  press: (key: Key) => void
  mark: (sign: Mark) => void
  take: (value: string) => void
  remove: () => void
  standard: () => void
  close: () => void
}

export function KanaPad({
  open,
  choices,
  pending,
  unmatched,
  press,
  mark,
  take,
  remove,
  standard,
  close,
}: PadProps) {
  createEffect(() => {
    if (!open) return
    const tray = document.getElementById('kana-pad')!
    const release = bindKeys(tray, press)
    setTyping('kana', true)
    const log = document.getElementById('log')
    if (log) log.scrollTop = log.scrollHeight
    const composer = tray.closest('.composer')!
    // The path still holds a candidate that its own tap has just replaced.
    const outside = (e: Event) => {
      if (!e.composedPath().includes(composer) && getSelection()?.isCollapsed !== false) close()
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    // iOS sends no click to the document for plain text, but it does to an element that listens.
    const stage = document.getElementById('stage')!
    stage.addEventListener('click', outside)
    document.addEventListener('keydown', escape)
    onCleanup(() => {
      stage.removeEventListener('click', outside)
      document.removeEventListener('keydown', escape)
      release()
      setTyping('kana', false)
    })
  })
  return (
    <div id="kana-pad" hidden={!open}>
      <div className="kana-options">
        <button className="kana-swap" type="button" aria-label="標準のキーボードにする" onClick={standard}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <ellipse cx="12" cy="12" rx="4.6" ry="10" />
            <path d="M12 2v20M2 12h20M5 5.3q7 4 14 0M5 18.7q7-4 14 0" />
          </svg>
        </button>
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
          {unmatched && <p>はじくと1字ずつ打てる</p>}
        </div>
        <button type="button" aria-label="1文字消す" onClick={remove}>
          <svg
            viewBox="0 0 26 20"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M8 2h15a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8l-7-8zM12 7l6 6M18 7l-6 6" />
          </svg>
        </button>
      </div>
      <div className="kana-keys">
        <button type="button" className="kana-mark" aria-label="濁点" onClick={() => mark('゛')}>
          <b>゛</b>
        </button>
        {rows.slice(0, 5).map((row) => (
          <button key={row} type="button" data-row={row} aria-label={row + '行'}>
            {row}
          </button>
        ))}
        <button type="button" className="kana-mark" aria-label="小さい字" onClick={() => mark('小')}>
          小
        </button>
        <button type="button" className="kana-mark" aria-label="半濁点" onClick={() => mark('゜')}>
          <b>゜</b>
        </button>
        {rows.slice(5).map((row) => (
          <button key={row} type="button" data-row={row} aria-label={row + '行'}>
            {row}
          </button>
        ))}
        <button type="button" className="kana-mark" data-row="、" aria-label="句読点">
          、。
          <br />
          ？！
        </button>
      </div>
      <div className="kana-guide" hidden aria-hidden="true"></div>
    </div>
  )
}
