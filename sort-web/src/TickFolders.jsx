/** Ticks put away earlier: one row per folder, tap to read the names or load them back. */
import { useState } from 'react'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const when = (ms) => {
  const d = new Date(ms)
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

export default function TickFolders({ folders, ticks, onLoad, onBack }) {
  const [open, setOpen] = useState(null)
  // How many of a folder's ticks are not on the ledger now.
  const missing = (f) => (f.ids ?? []).filter((id) => !ticks.has(String(id))).length
  return (
    <div className="body">
      <div className="lg-head">
        <button className="linkbtn" onClick={onBack}>‹ All customers</button>
      </div>
      <div className="lg-list">
        {folders.map((f) => (
          <div key={f.id}>
            <button className="tf-row" aria-expanded={open === f.id} onClick={() => setOpen(open === f.id ? null : f.id)}>
              <b>Folder {f.no}</b>
              <span>{when(f.at)}</span>
              <span>{f.names.length} ticked</span>
            </button>
            {open === f.id && (
              <>
                <div className="tf-load">
                  <button className="btn must" disabled={!missing(f)} onClick={() => onLoad(f)}>
                    {missing(f) ? 'Load ticks' : 'Loaded'}
                  </button>
                </div>
                <ul className="tf-names">
                  {f.names.map((name, i) => <li key={i}>{name}</li>)}
                </ul>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
