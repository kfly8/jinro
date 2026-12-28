'use client'

import { createSignal, onMount } from '@barefootjs/client'
import { NAME_MAX, PASSPHRASE_MAX, PASSPHRASE_MIN } from '../shared/protocol'
import { closeDialog, openDialog } from '@/components/dialogs'
import { initialProfile, joinRoom, suggest } from '../client/entry'

const faces = [
  '星の赤いぼうし', 'ふたつのおだんご', '白いひげとめがね', 'ふくろう',
  '麦わらぼうし', '星のヘアバンド', 'きつね', '白いおだんごとめがね',
  '青いぼうしと口ひげ', 'うさぎ', '緑のはちまき', '赤い星かざり',
]
const missing = '候補を読みこめませんでした。合言葉は部屋をつくるときに決まります。'
export function EntryForm() {
  const [creating, setCreating] = createSignal(true)
  const [busy, setBusy] = createSignal(false)
  const [phrase, setPhrase] = createSignal('')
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
  const fill = () => {
    const p = new URLSearchParams(location.hash.slice(1)).get('p')
    choose(!p)
    if (p) setPhrase(p)
  }
  onMount(() => {
    const saved = initialProfile()
    setName(saved.name)
    setAvatar(saved.avatar)
    window.addEventListener('hashchange', fill)
    fill()
  })
  const submit = async (e: Event) => {
    e.preventDefault()
    if (busy()) return
    setBusy(true)
    setIssue(await joinRoom(creating(), creating() ? proposal() : phrase().trim(), name().trim(), avatar()))
    setBusy(false)
  }
  return (
    <form className="paper entry" onSubmit={submit}>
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
          <span hidden id="current-face">今の顔は{faces[avatar()]}</span>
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
          <button type="button" onClick={() => closeDialog('faces')}>閉じる</button>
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
      <label>
        <span>
          <ruby>
            合言葉<rt>あいことば</rt>
          </ruby>
        </span>
        <div className="line">
          <span className="proposal" hidden={!creating()}>{proposal()}</span>
          <input
            hidden={creating()}
            disabled={creating()}
            required
            minlength={PASSPHRASE_MIN}
            maxlength={PASSPHRASE_MAX}
            placeholder="4〜24文字"
            value={phrase()}
            onInput={(e) => setPhrase(e.target.value)}
          />
          <button type="button" hidden={!creating()} onClick={() => refresh()}>
            別の候補
          </button>
        </div>
      </label>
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
    </form>
  )
}
