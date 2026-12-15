import Summary from './Summary'
import type {Report} from './report'
import {HZ} from './config'

export default function Ledger({report,next}:{report:Report;next:()=>void}){
  return <main className="stormScrim"><section className="resultPanel ledger">
    <h2>Dispatch ledger</h2>
    <Summary stats={report.stats}/>
    <div className="panelScroll">{report.ledger?.map(group=><section key={group.zone}>
      <h3>{group.zone==='tech'?'Tech Corridor':'Ward 14'} · {group.saved} saved · {group.lost.length} lost</h3>
      <p>SUTRA-9 alone would have lost {group.alone.join(', ')||'no callers'}.</p>
      {group.rows.map(row=><div key={row.id}><span>{row.person}</span>
        <strong className={row.event}>{row.event.toUpperCase()}</strong>
        <time>{(row.tick/HZ).toFixed(1)}s</time></div>)}
    </section>)}</div>
    <footer className="pinned"><button onClick={next}>Skip to results</button></footer>
  </section></main>
}
