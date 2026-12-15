import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { audio } from '../src/audio/engine.ts'

const dist=new URL('../dist/',import.meta.url)
const html=readFileSync(new URL('index.html',dist),'utf8')
for(const [,path] of html.matchAll(/(?:src|href)="([^"]+)"/g))
  assert(path.startsWith('/assets/')||path.startsWith('data:'),path)
const inert=new Set([
  'https://react.dev/errors/',
  'http://www.w3.org/1999/xhtml', // Three creates canvases with createElementNS
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1998/Math/MathML',
  'http://www.w3.org/1999/xlink',
  'http://www.w3.org/XML/1998/namespace',
])
for(const file of readdirSync(new URL('assets/',dist))) {
  assert.match(file,/\.(js|css)$/)
  const source=readFileSync(new URL('assets/'+file,dist),'utf8')
  assert.doesNotMatch(source,/new WebSocket|@import\s|url\(\s*['"]?(?:https?:)?\/\//)
  for(const [url] of source.matchAll(/https?:\/\/[A-Za-z0-9.:_/-]+/g))
    assert(inert.has(url)||url==='http://127.0.0.1:8000/api/',url)
}
// Node has no AudioContext. Check that the unavailable-audio path is silent.
assert.equal(await audio.start(),false)
audio.clunk()
audio.mute(true)
audio.weather(1)
audio.siren(0,0,0,true)
console.log('Built asset reference scan and silent audio fallback passed')

