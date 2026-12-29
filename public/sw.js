self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

const offline = `<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0b263d">
<title>通信がつながっていません</title>
<style>
body { margin: 20vh 1rem 0; background: #0b263d; color: #fff9e9; text-align: center; font: 1rem/1.8 sans-serif }
h1 { font-size: 1.25rem }
a { display: inline-block; padding: .6rem 2rem; border-radius: 1rem; background: #ffda84; color: #0b263d }
</style>
<h1>通信がつながっていません</h1>
<p>Wi-Fiなどをたしかめて、<br>もう一度ためしてね。</p>
<a href="">もう一度</a>
<script>
  // An empty href alone would drop the invitation passphrase in the fragment.
  document.querySelector('a').onclick = (event) => {
    event.preventDefault()
    location.reload()
  }
</script>
</html>`

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.mode !== 'navigate' || new URL(request.url).pathname.startsWith('/api/')) return
  event.respondWith(
    fetch(request).catch(
      () => new Response(offline, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }),
    ),
  )
})
