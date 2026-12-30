'use client'
import { createSignal, createMemo, createEffect, onMount } from '@barefootjs/client'
import type { RoomView, ClientMessage, Phase, RoleId } from '../shared/protocol'
import { ROLE_IDS } from '../shared/protocol'
import { connect } from '../client/connection'
import { storedSeat } from '../client/storage'
import { fixture, phases } from '@/components/fixtures'
import { focused, stage } from '@/components/presentation'
import { roles } from '@/components/roles'
import { Toolbar } from './toolbar'
import { closeDialog, openDialog, promiseDialog } from '@/components/dialogs'
import { RoomHeader } from './room-header'
import { Instruction } from './instruction'
import { Choices } from './choices'
import { Actions } from './actions'
import { RoleCard } from './role-card'
import { Composer } from './composer'
import { ChatLog } from './chat-log'
import { ClaimDialog } from './claim-dialog'
import { Lobby } from './lobby'
import { Morning } from './morning'
import { Verdict } from './verdict'
import { Ending } from './ending'
import { Celebration } from './celebration'
import { Roster } from './roster'

export function Village({ preview }: { preview: boolean }) {
  const [view, setView] = createSignal<RoomView | null>(null)
  const [offline, setOffline] = createSignal(false)
  const [members, setMembers] = createSignal(false)
  const rosterMode = createMemo(() => {
    const current = view()?.phase
    if (!current || !['day', 'night', 'vote', 'runoff', 'hunter'].includes(current)) return 'inline'
    return members() ? 'open' : 'closed'
  })
  const [issue, setIssue] = createSignal('')
  const [status, setStatus] = createSignal('')
  const [other, setOther] = createSignal(false)
  const [phase, setPhase] = createSignal<Phase>('lobby')
  const [role, setRole] = createSignal<RoleId>('seer')
  const [first, setFirst] = createSignal(false)
  const [sample, setSample] = createSignal('')
  const [ghost, setGhost] = createSignal(false)
  let syncPromise = (_phase: Phase) => {}
  let resume = () => {}
  let dispatch = (_message: ClientMessage) => {
    setStatus('見本のため操作は保存されません。')
    window.setTimeout(() => setStatus(''), 1800)
  }
  const send = (m: ClientMessage) => dispatch(m)
  onMount(() => {
    const adjust = () => {
      const viewport = window.visualViewport
      if (!viewport) return
      const keyboard = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
      document.documentElement.style.setProperty('--keyboard', keyboard + 'px')
      document.body.classList.toggle('typing', keyboard > 80)
    }
    window.visualViewport?.addEventListener('resize', adjust)
    window.visualViewport?.addEventListener('scroll', adjust)
    if (preview) {
      const q = new URLSearchParams(location.search)
      if (q.has('promise')) syncPromise = promiseDialog()
      const p = q.get('phase') ?? 'lobby'
      if (Object.hasOwn(phases, p)) setPhase(p as Phase)
      setRole(ROLE_IDS.find((r) => r === q.get('role')) ?? (p === 'hunter' ? 'hunter' : 'seer'))
      setFirst(q.get('day') === '0')
      setSample(q.get('step') ?? '')
      setGhost(q.has('ghost'))
      return
    }
    try {
      const seat = storedSeat()
      syncPromise = promiseDialog(seat.roomId)
      dispatch = connect(
        seat,
        (next) => {
          setView(next)
          setOffline(false)
        },
        setStatus,
        setIssue,
        (retry) => {
          closeDialog('secret')
          resume = retry
          setOther(true)
        },
        () => {
          document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach((dialog) => dialog.close())
          setView(null)
          setIssue('')
        },
        () => setOffline(true),
      )
    } catch {
      setStatus('ホームから部屋に入り直してね。')
    }
  })
  let scene = ''
  createEffect(() => {
    const current = view()
    const next = current ? stage(current) : undefined
    // Without a view the room is gone or reconnecting, and its message must stay reachable.
    syncPromise(next ?? 'lobby')
    if (!next) return
    if (scene === next) return
    const ballots = document.querySelector<HTMLDetailsElement>('.votes details')
    if (ballots) ballots.open = false
    scene = next
    setMembers(false)
    setIssue('')
    closeDialog('secret')
    closeDialog('kick')
    document.body.dataset.phase = next
    document.body.dataset.light =
      next === 'role' || next === 'night'
        ? 'night'
        : next === 'morning'
          ? 'morning'
          : ['vote', 'runoff', 'hunter', 'verdict'].includes(next)
            ? 'dusk'
            : 'day'
    // --sky transitions, but the browser needs the final colour immediately.
    const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (theme) theme.content = getComputedStyle(document.body).getPropertyValue('--sky-target').trim()
    window.scrollTo(0, 0)
  })
  // Another hunter's turn can become mine within the phase, and the card needs the screen.
  const mine = createMemo(() => focused(view()))
  createEffect(() => {
    if (mine()) setMembers(false)
  })
  createEffect(() => {
    if (preview) setView(fixture(phase(), role(), ghost(), Date.now(), first(), sample() === 'done'))
  })
  return (
    <div className="shell">
      <Toolbar view={offline() ? null : view()} />
      {preview && (
        <div id="switches">
          <select
            id="phase"
            aria-label="場面"
            value={phase()}
            onChange={(e) => {
              setPhase(e.target.value as Phase)
              if (e.target.value === 'hunter') setRole('hunter')
              setStatus('')
            }}
          >
            {Object.entries(phases).map((item) => (
              <option key={item[0]} value={item[0]}>
                {item[1]}
              </option>
            ))}
          </select>
          <select aria-label="役" value={role()} onChange={(e) => setRole(e.target.value as RoleId)}>
            {ROLE_IDS.map((r) => (
              <option key={r} value={r}>
                {roles[r][0]}
              </option>
            ))}
          </select>
          <label>
            <input type="checkbox" checked={first()} onChange={(e) => setFirst(e.target.checked)} />
            最初の夜
          </label>
          <select aria-label="操作" value={sample()} onChange={(e) => setSample(e.target.value)}>
            <option value="">選ぶ前</option>
            <option value="chosen">選択中</option>
            <option value="done">完了</option>
          </select>
          <label>
            <input type="checkbox" checked={ghost()} onChange={(e) => setGhost(e.target.checked)} />
            おばけ
          </label>
          <select
            aria-label="通信"
            onChange={(e) => {
              setStatus(e.target.value === 'offline' ? 'つなぎ直しています…' : '')
              setIssue(e.target.value === 'error' ? '部屋が見つかりませんでした。' : '')
            }}
          >
            <option value="">通常</option>
            <option value="offline">再接続</option>
            <option value="error">エラー</option>
          </select>
        </div>
      )}
      <RoomHeader view={view()} />
      {status() && (
        <div id="status" role="status">
          {status()}
          {other() && (
            <button
              onClick={() => {
                setOther(false)
                resume()
              }}
            >
              この画面で続ける
            </button>
          )}
          <a href="/">ホームへ</a>
        </div>
      )}
      <main
        id="stage"
        hidden={!view()}
        data-members={rosterMode()}
        data-focused={focused(view()) ? 'yes' : 'no'}
      >
        <button className="members" aria-expanded={members()} onClick={() => setMembers(!members())}>
          {members() ? '戻る' : '名簿'}
        </button>
        <Celebration view={view()} />
        <Instruction view={view()} send={send} />
        <div className="play">
          <Lobby view={view()} send={send} />
          <Morning view={view()} />
          <RoleCard view={view()} send={send} />
          <Choices view={view()} send={send} previewPick={sample() === 'chosen'} />
          <Verdict view={view()} />
          <ChatLog view={view()} />
          <Composer view={focused(view()) && !view()?.you.alive ? null : view()} send={send} />
          <ClaimDialog view={view()} send={send} />
          <Actions view={view()} send={send} />
        </div>
        <Roster view={view()} send={send} />
        <Ending view={view()} send={send} />
        {view()?.phase === 'ended' && (
          <footer>
            <button onClick={() => openDialog('leave')}>部屋を出る</button>
          </footer>
        )}
        <dialog id="menu" aria-label="メニュー">
          <form method="dialog" className="row">
            <h2>メニュー</h2>
            <button>閉じる</button>
          </form>
          <button
            onClick={() => {
              closeDialog('menu')
              openDialog('leave')
            }}
          >
            部屋を出る
          </button>
        </dialog>
        <dialog id="leave" aria-label="部屋を出ますか？">
          <h2>部屋を出ますか？</h2>
          <form method="dialog" className="row">
            <button>やめる</button>
            <button onClick={() => send({ type: 'leave' })}>部屋を出る</button>
          </form>
        </dialog>
      </main>
      {issue() && (
        <div id="error" role="alert">
          {issue()}
          <button onClick={() => setIssue('')}>閉じる</button>
        </div>
      )}
    </div>
  )
}
