'use client'
import type { RoleId } from '../shared/protocol'
import { roles } from '@/components/roles'
export function RoleArt({ role }: { role: RoleId }) {
  return (
    <span className="role-label">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <use href={'#mark-' + role} />
      </svg>
      <ruby>
        {roles[role][0]}
        <rt>{roles[role][1]}</rt>
      </ruby>
    </span>
  )
}
