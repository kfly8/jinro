'use client'
import type { RoleId } from '../shared/protocol'
import { roles } from '@/components/roles'
export function RoleArt(props: { role: RoleId }) {
  return (
    <span className="role-label">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <use href={'#mark-' + props.role} />
      </svg>
      <ruby>
        {roles[props.role][0]}
        <rt>{roles[props.role][1]}</rt>
      </ruby>
    </span>
  )
}
