// A live progress page for long jobs, on this computer only. See docs/live-progress.md.
//   node scripts/live-progress.mjs jobs.json [port]
// jobs.json: [{ "title": "Voucher filing", "log": "C:/path/post.log", "total": 75,
//               "ok": "^OK ", "stop": "^STOP", "done": "^DONE", "working": "Posting one entry at a time." }]
// Each job is one column. ok, stop and done are patterns matched on each log line;
// a pattern with a group shows only what the group caught. Only lines that match are shown.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'

const [file, port = '48752'] = process.argv.slice(2)
if (!file) {
  console.error('Usage: node scripts/live-progress.mjs jobs.json [port]')
  process.exit(1)
}

const read = (path) => {
  try { return readFileSync(path, 'utf8').split(/\r?\n/).filter((l) => l.trim()) } catch { return null }
}
const pick = (lines, pattern) => {
  if (!pattern) return []
  const re = new RegExp(pattern)
  return lines.flatMap((l) => { const m = l.match(re); return m ? [m[1] ?? l] : [] })
}

// jobs.json is read afresh each time, so a job can be added while the page is open.
function data() {
  const jobs = JSON.parse(readFileSync(file, 'utf8')).map((j) => {
    const lines = read(j.log)
    const ok = pick(lines ?? [], j.ok)
    const stop = pick(lines ?? [], j.stop).at(-1)
    const finished = pick(lines ?? [], j.done).length > 0 || (!j.done && ok.length >= j.total)
    const state = stop ? 'stop' : finished ? 'done' : lines ? '' : 'wait'
    const line = stop ? `Stopped: ${stop.slice(0, 260)}`
      : finished ? (j.finished ?? 'Finished.')
      : lines ? (j.working ?? 'Working.') : 'Not started yet.'
    return { title: j.title, n: ok.length, total: j.total, state, line, rows: ok.slice(-200).reverse() }
  })
  return { time: new Date().toLocaleTimeString('en-GB'), jobs }
}

const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Live progress</title>
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@800&family=Barlow+Semi+Condensed:wght@500;600&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;min-width:0}
body{margin:0;background:#fff;color:#0e1318;font:500 16px/1.4 "Barlow Semi Condensed",Arial,sans-serif;font-variant-numeric:tabular-nums}
header{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:14px 18px;border-bottom:4px solid #0e1318}
h1,h2,.n{font-family:"Barlow Condensed","Arial Narrow",Arial;text-transform:uppercase;margin:0;font-weight:800;line-height:1.1}
h1{font-size:32px}h2{font-size:24px}.n{font-size:56px;margin:6px 0}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(340px,100%),1fr))}
section{padding:16px 18px;border-right:2px solid #c9cfd5}section:last-child{border-right:0}
.bar{height:22px;background:#edf0f3;border:2px solid #0e1318}
.bar i{display:block;height:100%;width:0;background:#0054b4;transition:width .4s}
.bar.done i{background:#007a3d}.bar.stop i{background:#c8102e}
.s{margin:8px 0 12px;font-weight:600}
ol{list-style:none;margin:0;padding:0;border-top:2px solid #0e1318;max-height:calc(100vh - 290px);overflow:auto}
li{padding:6px 0;border-bottom:1px solid #c9cfd5;font-size:15px;overflow-wrap:anywhere}
@media(max-width:720px){section{border-right:0;border-bottom:4px solid #0e1318}ol{max-height:38vh}.n{font-size:44px}}
</style></head><body><header><h1>Live progress</h1><span id="t" role="status"></span></header><main id="m"></main>
<script>
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
const seen=[]
async function go(){
  try{
    const d=await(await fetch('data',{cache:'no-store'})).json(),m=document.getElementById('m')
    document.getElementById('t').textContent='Updated '+d.time
    while(m.children.length>d.jobs.length)m.lastChild.remove()
    d.jobs.forEach((j,i)=>{
      let s=m.children[i]
      if(!s){s=el('section');const b=el('div','bar');b.append(el('i'));s.append(el('h2'),el('div','n'),b,el('p','s'),el('ol'));m.append(s)}
      const [h,n,b,p,o]=s.children
      h.textContent=j.title
      n.textContent=j.n+' of '+j.total
      b.className='bar '+j.state
      b.firstChild.style.width=Math.min(100,j.n/j.total*100)+'%'
      p.textContent=j.line
      const key=j.rows.join('|')
      if(seen[i]!==key){seen[i]=key;o.replaceChildren(...j.rows.map(r=>el('li','',r)))}
    })
  }catch{document.getElementById('t').textContent='The progress page has stopped'}
  setTimeout(go,2000)
}
go()
</script></body></html>`

createServer((req, res) => {
  if (req.url === '/data') {
    try {
      const body = JSON.stringify(data())
      res.setHeader('content-type', 'application/json')
      res.end(body)
    } catch (e) {
      res.statusCode = 500
      res.end(String(e.message))
    }
  } else if (req.url === '/') {
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.end(html)
  } else {
    res.statusCode = 404
    res.end()
  }
}).listen(Number(port), '127.0.0.1', () => console.log(`Live progress: http://127.0.0.1:${port}/`))
