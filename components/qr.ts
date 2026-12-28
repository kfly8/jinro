import { encode } from 'uqr'
export function qrPath(url: string) {
  if (!url) return { box: '0 0 1 1', path: '' }
  const { data, size } = encode(url, { border: 4 })
  return {
    box: '0 0 ' + size + ' ' + size,
    path: data
      .map((row, y) => row.map((dot, x) => (dot ? 'M' + x + ' ' + y + 'h1v1h-1Z' : '')).join(''))
      .join(''),
  }
}
