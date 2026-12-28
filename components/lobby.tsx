'use client'
import { createSignal, createMemo, onMount, createEffect } from '@barefootjs/client'
import { ROLE_IDS, MIN_SEATS, MAX_SEATS, type RoomSettings, type RoleId } from '../shared/protocol'
import type { Controls } from '@/components/presentation'
import { roles } from '@/components/roles'
import { qrPath } from '@/components/qr'
import { faceChanged } from '../client/storage'
import { invite } from '../client/connection'
import { preset, resizeRoles } from '../client/settings'
import { RoleArt } from './role-art'
export function Lobby(props: Controls) {
  const [origin, setOrigin] = createSignal('')
  const [changed, setChanged] = createSignal(false)
  createEffect(() => {
    const view = props.view
    if (!view || view.phase !== 'lobby') setChanged(false)
    else if (faceChanged(view)) setChanged(true)
  })
  const [copied, setCopied] = createSignal('')
  onMount(() => setOrigin(location.origin))
  const phrase = createMemo(() => (props.view?.phase === 'lobby' ? props.view.passphrase : ''))
  const url = createMemo(() => (phrase() && origin() ? invite(origin(), phrase()) : ''))
  const code = createMemo(() => qrPath(url()))
  const host = createMemo(() => !!props.view?.you.isHost)
  const settings = createMemo(() => props.view?.settings)
  const seats = createMemo(() => settings()?.seats ?? 0)
  const issues = createMemo(() => props.view?.settingsErrors ?? [])
  const counts = createMemo(() =>
    ROLE_IDS.map((id) => ({ id, n: settings()?.roles[id] ?? 0, label: roles[id][0] })),
  )
  const change = (patch: Partial<RoomSettings>) => {
    const s = settings()
    if (s && host() && props.view?.phase === 'lobby')
      props.send({ type: 'settings', settings: { ...s, ...patch } })
  }
  const adjust = (id: RoleId, n: number) => {
    const s = settings()
    if (s) change({ roles: { ...s.roles, [id]: n } })
  }
  const resize = (n: number) => {
    const current = settings()
    if (current) change({ seats: n, roles: resizeRoles(current, n) })
  }
  createEffect(() => {
    url()
    setCopied('')
  })
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url())
      setCopied('コピーしました')
    } catch {
      setCopied('リンクを選んでコピーしてね')
    }
  }
  return (
    <section className="paper lobby" hidden={!phrase()}>
      {changed() && <p role="status">その顔はもう使われていたので、今回はこの顔で遊ぶよ。</p>}
      <div className="invite">
        <svg viewBox={code().box} role="img" aria-label="部屋に入るQRコード">
          <path d={code().path} />
        </svg>
        <div>
          <small>
            <ruby>
              合言葉<rt>あいことば</rt>
            </ruby>
          </small>
          <h2>{phrase()}</h2>
          <button onClick={copy}>リンクをコピー</button>
          <small role="status">{copied()}</small>
          {copied().startsWith('リンク') && <input aria-label="招待リンク" readonly value={url()} />}
        </div>
      </div>
      <div className="row">
        <h3>村の人数</h3>
        <div className="step">
          {host() && (
            <button
              aria-label="人数を減らす"
              disabled={seats() <= MIN_SEATS}
              onClick={() => resize(seats() - 1)}
            >
              −
            </button>
          )}
          {seats()}人
          {host() && (
            <button
              aria-label="人数を増やす"
              disabled={seats() >= MAX_SEATS}
              onClick={() => resize(seats() + 1)}
            >
              ＋
            </button>
          )}
        </div>
      </div>
      <p className="note">空いた席にはAIが入ります。</p>
      <details className="settings">
        <summary>役の組み合わせと時間</summary>
        {host() && <button onClick={() => change({ roles: preset(seats()) })}>おすすめに戻す</button>}
        {counts().map((item) => (
          <div className="row" key={item.id}>
            <RoleArt role={item.id} />
            <div className="step">
              <button
                hidden={!host()}
                aria-label={item.label + 'を減らす'}
                disabled={item.n === 0}
                onClick={() => adjust(item.id, item.n - 1)}
              >
                −
              </button>
              {item.n}
              <button
                hidden={!host()}
                aria-label={item.label + 'を増やす'}
                disabled={item.n >= seats()}
                onClick={() => adjust(item.id, item.n + 1)}
              >
                ＋
              </button>
            </div>
          </div>
        ))}
        <label className="row">
          話し合い
          <select
            value={String(settings()?.daySeconds)}
            disabled={!host()}
            onChange={(e) => change({ daySeconds: Number(e.target.value) as RoomSettings['daySeconds'] })}
          >
            <option value="120">2分</option>
            <option value="180">3分</option>
            <option value="300">5分</option>
          </select>
        </label>
        <label className="line">
          <input
            type="checkbox"
            checked={!!settings()?.firstNightSeer}
            disabled={!host()}
            onChange={(e) => change({ firstNightSeer: e.target.checked })}
          />
          最初の夜から占う人を選べる
        </label>
      </details>
      {issues().map((issue) => (
        <p className="issue" key={issue}>
          {issue}
        </p>
      ))}
      {host() && (
        <button
          className="primary"
          disabled={issues().length > 0}
          onClick={() => props.send({ type: 'start' })}
        >
          ゲームを始める
        </button>
      )}
    </section>
  )
}
