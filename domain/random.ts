export type Random = () => number

export const pick = <T>(a: T[], random: Random): T => a[Math.floor(random() * a.length)]
export function shuffle<T>(a: T[], random: Random) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
