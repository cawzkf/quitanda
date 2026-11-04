/** Model separate local clients without sharing the dev server's single-IP auth quota. */
export function qaHeaders() {
  const segments = crypto.randomUUID().replaceAll('-', '').match(/.{4}/g)!.slice(0, 6)
  return { Origin: 'http://127.0.0.1:5173', 'CF-Connecting-IP': `2001:db8:${segments.join(':')}` }
}
