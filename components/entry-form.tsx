'use client'

import { createSignal, onMount } from '@barefootjs/client'
import { NAME_MAX, PASSPHRASE_MAX } from '../shared/protocol'
import { closeDialog, openDialog } from '@/components/dialogs'
import { Install } from './install'
import { initialProfile, joinRoom, returnOption, returnToRoom, spread, suggest } from '../client/entry'

export const faces = [
  '星の赤いぼうし',
  'ふたつのおだんご',
  '白いひげとめがね',
  'ふくろう',
  '麦わらぼうし',
  '星のヘアバンド',
  'きつね',
  '白いおだんごとめがね',
  '青いぼうしと口ひげ',
  'うさぎ',
  '緑のはちまき',
  '赤い星かざり',
  'ココア色の子犬',
  '青い小鳥',
  '葉っぱのくま',
  'どんぐりのりす',
  'すずの三毛ねこ',
]
const boxes = ['ひとつめ', 'ふたつめ', 'みっつめ']
const missing = '候補を読みこめませんでした。合言葉は部屋をつくるときに決まります。'
export function EntryForm() {
  const [creating, setCreating] = createSignal(true)
  const [busy, setBusy] = createSignal(false)
  const [words, setWords] = createSignal<string[]>(['', '', ''])
  const [proposal, setProposal] = createSignal('')
  const [name, setName] = createSignal('')
  const [avatar, setAvatar] = createSignal(0)
  const pick = (index: number) => {
    setAvatar(index)
    closeDialog('faces')
  }
  const [issue, setIssue] = createSignal('')
  const refresh = async () => {
    const value = await suggest()
    setProposal(value)
    // Leave a message about creating the room alone.
    if (creating() && (!issue() || issue() === missing)) setIssue(value ? '' : missing)
  }
  const choose = (mode: boolean) => {
    setIssue('')
    setCreating(mode)
    if (mode && !proposal()) void refresh()
  }
  const [recent, setRecent] = createSignal<ReturnType<typeof returnOption>>(undefined)
  let expiry: number | undefined
  const updateRecent = () => {
    const seat = returnOption()
    setRecent(seat)
    window.clearTimeout(expiry)
    if (seat) expiry = window.setTimeout(updateRecent, seat.expires - Date.now())
  }
  const resume = () => {
    if (!returnToRoom(recent()?.playerId)) setRecent(undefined)
  }
  const fill = () => {
    updateRecent()
    const p = new URLSearchParams(location.hash.slice(1)).get('p')
    choose(!p)
    if (p) setWords(spread(['', '', ''], 0, p))
  }
  const focusEmpty = (after: number) => {
    const next = words().findIndex((word, i) => i > after && !word)
    if (next > 0) document.getElementById('word-' + next)?.focus()
    return next > 0
  }
  const write = (at: number, input: HTMLInputElement) => {
    const text = input.value
    const split = /[\s・･、。,.]/.test(text.trimStart())
    setWords(spread(words(), at, text))
    // The word itself may be unchanged, and then the separator would stay on the screen.
    if (input.value !== words()[at]) input.value = words()[at]
    if (split) focusEmpty(at)
  }
  onMount(() => {
    if ('serviceWorker' in navigator) {
      const register = () => navigator.serviceWorker.register('/sw.js').catch(() => {})
      if (document.readyState === 'complete') void register()
      else window.addEventListener('load', register, { once: true })
    }
    const saved = initialProfile()
    setName(saved.name)
    setAvatar(saved.avatar)
    // The JSX types lack this attribute. It labels the phone's Enter key 「次へ」.
    for (const i of [0, 1]) document.getElementById('word-' + i)?.setAttribute('enterkeyhint', 'next')
    window.addEventListener('storage', updateRecent)
    window.addEventListener('pageshow', updateRecent)
    window.addEventListener('hashchange', fill)
    fill()
  })
  const submit = async (e: Event) => {
    e.preventDefault()
    if (busy()) return
    setBusy(true)
    setIssue(
      await joinRoom(creating(), creating() ? proposal() : words().join('・'), name().trim(), avatar()),
    )
    setBusy(false)
  }
  return (
    <form className="paper entry" onSubmit={submit}>
      {recent() && (
        <button type="button" className="primary" disabled={busy()} onClick={resume}>
          {recent()?.name}で<br />
          さっきの
          <ruby>
            部屋<rt>へや</rt>
          </ruby>
          にもどる
        </button>
      )}
      <div className="tabs">
        <button type="button" aria-pressed={creating()} onClick={() => choose(true)}>
          部屋をつくる
        </button>
        <button type="button" aria-pressed={!creating()} onClick={() => choose(false)}>
          合言葉で入る
        </button>
      </div>
      <div className="nickname">
        <label for="nickname">ニックネーム</label>
        <div className="line">
          <button
            type="button"
            className="face"
            aria-label="顔をえらぶ"
            aria-describedby="current-face"
            aria-haspopup="dialog"
            onClick={() => openDialog('faces')}
          >
            <svg aria-hidden="true" viewBox="0 0 100 100">
              <use href={'#face-' + avatar()} />
            </svg>
          </button>
          <span hidden id="current-face">
            今の顔は{faces[avatar()]}
          </span>
          <input
            id="nickname"
            required
            maxlength={NAME_MAX}
            placeholder="例）こむぎ"
            value={name()}
            onInput={(e) => setName(e.target.value)}
          />
        </div>
      </div>
      <dialog id="faces" aria-labelledby="faces-title">
        <div className="row">
          <h2 id="faces-title">顔をえらぼう</h2>
          <button type="button" onClick={() => closeDialog('faces')}>
            閉じる
          </button>
        </div>
        <div className="face-grid">
          {faces.map((label, i) => (
            <button
              type="button"
              key={label}
              className="face"
              aria-label={label}
              aria-pressed={avatar() === i}
              onClick={() => pick(i)}
            >
              <svg aria-hidden="true" viewBox="0 0 100 100">
                <use href={'#face-' + i} />
              </svg>
            </button>
          ))}
        </div>
      </dialog>
      <div className="phrase" role="group" aria-labelledby="phrase">
        <span id="phrase">
          <ruby>
            合言葉<rt>あいことば</rt>
          </ruby>
          <span hidden={creating()}>を3つ入れてね</span>
        </span>
        <div className="line" hidden={!creating()}>
          <span className="proposal">{proposal()}</span>
          <button type="button" onClick={() => refresh()}>
            別の候補
          </button>
        </div>
        <div className="words" hidden={creating()}>
          {boxes.map((label, i) => (
            <input
              key={label}
              id={'word-' + i}
              aria-label={label + 'の合言葉'}
              placeholder={label}
              disabled={creating()}
              required
              maxlength={PASSPHRASE_MAX}
              autocomplete="off"
              value={words()[i]}
              onInput={(e) => {
                // Splitting in the middle of a conversion would break the keyboard's own text.
                if (!(e as unknown as InputEvent).isComposing) write(i, e.target)
              }}
              onCompositionEnd={(e) => write(i, e.target as HTMLInputElement)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.isComposing && words()[i] && focusEmpty(i)) e.preventDefault()
              }}
            />
          ))}
        </div>
      </div>
      <p className="issue" role="alert">
        {issue()}
      </p>
      <button className="primary" type="submit" disabled={busy()}>
        {creating() ? '部屋をつくる　→' : '部屋に入る　→'}
      </button>
      <p className="note">
        AIの村人もいっしょに遊びます。
        <button type="button" className="link" onClick={() => openDialog('promise')}>
          おやくそく
        </button>
      </p>
      <Install />
    </form>
  )
}
