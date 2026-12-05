import { useEffect, useState } from 'react'
import { monthPay, ladderLine, lostLine, halves, bonusGiven } from './pay.js'
import { monthBook, monthEvents } from './payBook.js'
import { RunChase } from './cricket/lazy.jsx'
import { PaySheet, readPending } from './PaySheet.jsx'

/*
 * The Pay tab, straight from the Staff Payments register.
 *
 * Money goes through one register, Staff Payments, which writes the cash book
 * too. The Pay button here (PaySheet.jsx) pays today's wages into that same
 * register; advances, rates and reversals stay in Cashier. This tab used to work out its own take-home and take its own
 * advances, so it could disagree with the register and an advance typed here was
 * refused by the server without a word. Now it shows the register's own figures
 * for the month and the sum that gets there, line by line, and the Pay button
 * is the only thing on it that writes.
 *
 * Tuesday pay and the attendance bonus are the figures the register does not
 * hold; they are worked out by pay.js and kept out of the register's sum. So
 * that nothing owed is missed, every worker's row and the totals at the top
 * also list them as money still to pay: wages owed, Tuesday pay (how many
 * Tuesdays, at the day's rate) and the bonus, each on its own line.
 */

const pad = (n) => String(n).padStart(2, '0')
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const ym = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const fmtDay = (s) => { const [, m, d] = s.split('-').map(Number); return `${d} ${MON[m - 1]}` }
const wdOf = (s) => WD[new Date(`${s}T12:00:00`).getDay()]
const MARK = { P: 'Present', H: 'Half day', N: 'Absent', L: 'Leave, unpaid', C: 'Closed', '': 'Not marked' }
const MARK_SHORT = { P: 'P', H: '½', N: 'A', L: 'L', C: 'Shut', '': '-' }

/** A balance in words: the shop owes wages, or an advance is still out. */
function balanceSay(n) {
  if (n > 0) return { word: 'To pay', amount: n, kind: 'due' }
  if (n < 0) return { word: 'Advance left', amount: -n, kind: 'adv' }
  return { word: 'Settled', amount: 0, kind: 'zero' }
}

/**
 * Tuesday pay and the bonus for one worker's month (pay.js), plus each
 * Tuesday of the month and where it stands: kept, lost to a missed Monday or
 * Wednesday, or still ahead.
 */
function extrasFor({ name, rate, cursor, statusFor, todayKey }) {
  const y = cursor.getFullYear()
  const m0 = cursor.getMonth()
  const dim = new Date(y, m0 + 1, 0).getDate()
  const days = Array.from({ length: dim }, (_, i) => new Date(y, m0, i + 1))
  const entries = days.map((d) => {
    const status = statusFor(d, name)
    return { date: d, status, future: dateKey(d) > todayKey || (dateKey(d) === todayKey && !status) }
  })
  const r = monthPay({ entries, rate, given: bonusGiven(name, y, m0) })
  const lost = new Set(r.lostTuesdays.map((d) => d.getDate()))
  const tuesdayDays = entries.filter((e) => e.date.getDay() === 2).map((e) => ({
    day: e.date.getDate(),
    state: lost.has(e.date.getDate()) ? 'lost' : e.future ? 'ahead' : 'kept',
  }))
  return { r, tuesdayDays, ahead: r.best > r.attended }
}

/** One line on what Tuesday pay and the bonus come to, for a worker's row. */
function extrasLine(x, rate) {
  const { r } = x
  if (!r.enough) {
    const more = r.need - r.attended
    return x.ahead
      ? `Tuesday pay: ${halves(more)} more day${more === 1 ? '' : 's'} needed (${r.tuesdaysPaid} of ${r.tuesdays} Tuesdays still open)`
      : `No Tuesday pay: ${halves(r.attended)} days, needed ${halves(r.need)}`
  }
  const bonus = r.bonus ? ` · Bonus ${inr(r.bonus)}` : r.missed.length ? ' · No bonus' : ''
  return `Tuesdays ${r.tuesdaysPaid} of ${r.tuesdays} x ${inr(rate)} = ${inr(r.tueBonus)}${bonus}`
}

export function PayView({ cursor, setCursor, staff, statusFor, loading, board, boardLoading, boardFailed, asOf, cricket, onPay }) {
  const y = cursor.getFullYear()
  const m0 = cursor.getMonth()
  const month = ym(cursor)
  const stepM = (n) => setCursor(new Date(y, m0 + n, 1))
  const todayKey = dateKey(new Date())
  const future = month > todayKey.slice(0, 7)
  // Pay is for today only: this month's figures are as of today.
  const isThisMonth = month === todayKey.slice(0, 7)

  const [open, setOpen] = useState('')
  const [paying, setPaying] = useState('')
  const [paid, setPaid] = useState(null)
  useEffect(() => { setPaid(null); setOpen('') }, [month])

  const ready = !future && board?.date === asOf
  // Every worker on one screen, in the staff list's order, plus anybody the
  // register keeps who has since left the list.
  const names = ready ? [...new Set([...staff, ...board.rows.filter((r) => r.profile).map((r) => r.staff)])] : staff
  const lines = ready ? names.map((name) => {
    const row = board.rows.find((r) => r.staff === name) || null
    const kept = !!row?.profile && asOf >= row.profile.startDate
    const book = kept ? monthBook(row, month) : null
    const extra = book && !loading ? extrasFor({ name, rate: book.rate, cursor, statusFor, todayKey }) : null
    return { name, row, kept, book, extra }
  }) : []
  const totalDue = lines.reduce((n, l) => n + (l.book && l.book.closing > 0 ? l.book.closing : 0), 0)
  const totalAdv = lines.reduce((n, l) => n + (l.book && l.book.closing < 0 ? -l.book.closing : 0), 0)
  const totalTue = lines.reduce((n, l) => n + (l.extra?.r.tueBonus || 0), 0)
  const tuesdaysToPay = lines.reduce((n, l) => n + (l.extra?.r.enough ? l.extra.r.tuesdaysPaid : 0), 0)
  const totalBonus = lines.reduce((n, l) => n + (l.extra?.r.bonus || 0), 0)
  const monthRunning = isThisMonth && lines.some((l) => l.extra?.ahead)
  const pending = readPending()
  const payingLine = lines.find((l) => l.name === paying)

  return (
    <div className="card">
      <div className="payhdr"><span className="mgttl">Wages</span></div>
      <div className="payread">Advances, rates and reversals are done in Cashier, Staff Payments.</div>

      <div className="datenav">
        <button onClick={() => stepM(-1)} aria-label="Previous month">‹</button>
        <div className="dbig">{MON[m0]} {y}</div>
        <button onClick={() => stepM(1)} aria-label="Next month">›</button>
      </div>

      {future ? (
        <div className="paynote">Nothing yet for {MON[m0]} {y}.</div>
      ) : !ready ? (
        <div className="paynote">{boardLoading ? 'Loading the register…' : boardFailed ? 'Could not reach the register. Check the internet and open Pay again.' : 'Loading…'}</div>
      ) : (
        <>
          <div className="paytotals">
            <div data-kind="due"><small>To pay, all staff</small><b>{inr(totalDue)}</b></div>
            <div data-kind="adv"><small>Advance out</small><b>{inr(totalAdv)}</b></div>
            <span>on {fmtDay(asOf)}</span>
          </div>
          {!loading && (
            <div className="paytotals payextra" aria-label="Not in the register">
              <div><small>Tuesday pay{tuesdaysToPay ? `, ${tuesdaysToPay} Tuesday${tuesdaysToPay === 1 ? '' : 's'}` : ''}</small><b>{inr(totalTue)}</b></div>
              <div><small>Bonus</small><b>{inr(totalBonus)}</b></div>
              <div data-kind="due"><small>Everything to pay</small><b>{inr(totalDue + totalTue + totalBonus)}</b></div>
              <span>{monthRunning ? 'so far, month not over' : 'wages + Tuesdays + bonus'}</span>
            </div>
          )}

          <div className="paylist">
            {lines.map(({ name, row, kept, book, extra }) => {
              const now = book ? balanceSay(book.closing) : null
              const isOpen = open === name && !!book
              const canPay = isThisMonth && kept
              return (
                <div className="spitem" key={name} data-open={isOpen || undefined}>
                  <div className="sprow" data-kind={now?.kind}>
                    <button className="spmain" disabled={!book} aria-expanded={book ? isOpen : undefined}
                      onClick={() => setOpen(isOpen ? '' : name)}>
                      <span className="spname">{name}</span>
                      <span className="spsub">
                        {!row?.profile ? 'Not in the register yet'
                          : !kept ? `Kept from ${fmtDay(row.profile.startDate)}`
                            : `${book.worked} day${book.worked === 1 ? '' : 's'} · earned ${inr(book.earned)} · given ${inr(book.paid + book.advanced)}`}
                      </span>
                      {extra && <span className="spsub spextra" data-on={extra.r.enough || undefined}>{extrasLine(extra, book.rate)}</span>}
                    </button>
                    {now && (
                      <div className="spfig">
                        <small>{now.word}</small>
                        <b>{now.kind === 'zero' ? inr(0) : inr(now.amount)}</b>
                      </div>
                    )}
                    {canPay && (
                      <button className="sppay" onClick={() => { setPaid(null); setPaying(name) }}>
                        {pending?.staff === name ? 'Finish' : 'Pay'}
                      </button>
                    )}
                  </div>
                  {paid?.staff === name && (
                    <div className="paydone" role="status">Paid {name} {inr(paid.amount)} {paid.mode === 'online' ? 'online' : 'in cash'}. It is in Staff Payments and the cash book.</div>
                  )}
                  {isOpen && (
                    <div className="spdetail">
                      <Book name={name} book={book} extra={extra} asOf={asOf} cursor={cursor} cricket={cricket} />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          {!isThisMonth && <div className="paynote">Pay is only for today, on this month.</div>}

          <PayHistory events={monthEvents(board.rows, month)} monthName={MON[m0]} />
        </>
      )}

      {payingLine?.row && (
        <PaySheet row={payingLine.row} date={asOf} onPay={onPay} onClose={() => setPaying('')}
          onDone={(p) => { setPaying(''); setPaid(p) }} />
      )}
    </div>
  )
}

// Shop time, whatever the phone's clock is set to.
const fmtTime = (ms) => {
  const d = new Date(ms + 330 * 60_000)
  const h = d.getUTCHours()
  return `${(h % 12) || 12}:${pad(d.getUTCMinutes())} ${h < 12 ? 'am' : 'pm'}`
}

/** Every pay event of the month, all staff, newest first (payBook.js monthEvents). */
function PayHistory({ events, monthName }) {
  const say = (e) => {
    if (e.type === 'wage') return 'Wages'
    if (e.type === 'advance') return e.legacy ? 'Advance (old attendance record)' : 'Advance'
    if (e.type === 'reversed') return `Reversed ${e.of} paid ${fmtDay(e.paidOn)}`
    if (e.type === 'rate') return `Rate now ${inr(e.rate)} a day`
    return `Pay tracking started at ${inr(e.rate)} a day${e.openingDue ? `, wages owed ${inr(e.openingDue)}` : ''}${e.openingAdvance ? `, advance ${inr(e.openingAdvance)}` : ''}`
  }
  return (
    <div className="payhist">
      <div className="mgttl">History, {monthName}</div>
      {events.length === 0 ? (
        <div className="paynote">Nothing paid or changed this month.</div>
      ) : events.map((e) => (
        <div className="histline" key={e.key} data-type={e.type} data-reversed={e.reversed || undefined}>
          <span>
            <em><b>{e.staff}</b> {say(e)}</em>
            <small>
              {wdOf(e.date)} {fmtDay(e.date)}{e.at ? `, ${fmtTime(e.at)}` : ''}
              {e.mode ? ` · ${e.mode === 'online' ? 'Online' : 'Cash'}` : ''}
              {e.note ? ` · ${e.note}` : ''}
              {e.reversed ? ' · reversed' : ''}
            </small>
          </span>
          {e.amount != null && <b className="histamt">{e.type === 'reversed' ? '+ ' : ''}{inr(e.amount)}</b>}
        </div>
      ))}
    </div>
  )
}

function Book({ name, book, extra, asOf, cursor, cricket }) {
  const now = balanceSay(book.closing)
  const carried = balanceSay(book.opening)
  const rateText = book.rates.map(inr).join(' then ')
  const daysToClear = now.kind === 'adv' && book.rate > 0 ? Math.ceil(now.amount / book.rate) : 0

  return (
    <>
      {extra && <ToPay book={book} extra={extra} />}

      {daysToClear > 0 && <div className="paynote">About {daysToClear} working day{daysToClear === 1 ? '' : 's'} to work the advance off at {inr(book.rate)} a day.</div>}

      <div className="paysum" aria-label="How it adds up">
        <div className="mgttl">How it adds up</div>
        <div className="sumrow">
          <span>{book.startedThisMonth ? `At the start, ${fmtDay(book.startDate)}` : 'Carried in from last month'}<small>{carried.word}</small></span>
          <b>{carried.kind === 'adv' ? '- ' : ''}{inr(carried.amount)}</b>
        </div>
        <div className="sumrow">
          <span>Earned<small>{book.worked} day{book.worked === 1 ? '' : 's'} at {rateText}{book.monthly ? `, plus ${inr(book.monthly)} monthly` : ''}</small></span>
          <b className="plus">+ {inr(book.earned)}</b>
        </div>
        <div className="sumrow">
          <span>Wages paid</span>
          <b className="minus">- {inr(book.paid)}</b>
        </div>
        <div className="sumrow">
          <span>Advances given</span>
          <b className="minus">- {inr(book.advanced)}</b>
        </div>
        <div className="sumrow total" data-kind={now.kind}>
          <span>{now.word}</span>
          <b>{now.kind === 'adv' ? '- ' : ''}{inr(now.amount)}</b>
        </div>
        <div className="paydays">
          Present {book.present} · Half {book.half} · Absent {book.absent}{book.leave ? ` · Leave ${book.leave}` : ''}
        </div>
      </div>

      <div className="paygiven">
        <div className="mgttl">Money given in {MON[cursor.getMonth()]}</div>
        {book.payments.length === 0 ? (
          <div className="paynote">None this month.</div>
        ) : book.payments.map((p) => (
          <div className="givenrow" key={p._id}>
            <span>
              <b>{p.kind === 'advance' ? 'Advance' : 'Wages'}</b>
              <small>{wdOf(p.date)} {fmtDay(p.date)}{p.mode ? ` · ${p.mode === 'online' ? 'Online' : 'Cash'}` : ''}{p.note ? ` · ${p.note}` : ''}</small>
            </span>
            <b>{inr(p.amount)}</b>
          </div>
        ))}
      </div>

      {extra && <TuesdayNote name={name} rate={book.rate} r={extra.r} ahead={extra.ahead} cricket={cricket} />}

      <details className="paydaily">
        <summary>Every day of {MON[cursor.getMonth()]}</summary>
        <table>
          <thead><tr><th>Day</th><th>Mark</th><th>Earned</th><th>Given</th><th>Balance</th></tr></thead>
          <tbody>
            {book.days.slice().reverse().map((d) => {
              const bal = balanceSay(d.balance)
              const given = (d.paid || 0) + (d.advanced || 0)
              return (
                <tr key={d.date}>
                  <td>{wdOf(d.date)} {Number(d.date.slice(8))}</td>
                  <td title={MARK[d.status] ?? d.status}>{MARK_SHORT[d.status] ?? d.status}</td>
                  <td>{d.earned ? inr(d.earned) : '-'}</td>
                  <td>{given ? inr(given) : '-'}</td>
                  <td data-kind={bal.kind}>{bal.kind === 'zero' ? '0' : `${inr(bal.amount)} ${bal.kind === 'due' ? 'due' : 'adv'}`}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="paynote">Balance: "due" is wages the shop owes, "adv" is advance still to be worked off.</div>
      </details>
    </>
  )
}

/** Tuesday pay and the bonus ladder: the shop's rule from pay.js, not in the register, so shown apart. */
function TuesdayNote({ name, rate, r, ahead, cricket }) {
  const top = r.steps[r.steps.length - 1].need
  const rungs = [
    { need: r.need, say: `Tuesday pay, ${inr(r.tuesdaysPaid * rate)} for ${r.tuesdaysPaid} of ${r.tuesdays} Tuesdays`, on: r.unlocked },
    ...r.steps.map((s) => ({ need: s.need, say: `+ ${inr(s.amount)} bonus`, on: s.reached && (!r.missed.length || r.given) })),
  ]
  const lost = r.missed.length ? (r.given ? `${lostLine(r)}. ` : `${lostLine(r)}. No bonus. `) : ''
  return (
    <div className="paytue">
      <div className="mgttl">Tuesday pay and bonus, not in the sum above</div>
      {cricket && <RunChase name={name} attended={r.attended} threshold={r.need} unlocked={r.unlocked} allLost={r.tuesdaysPaid === 0} />}
      <div className="motdays">{halves(r.attended)} days of {r.open} open</div>
      <div className="progress"><span className={r.unlocked ? 'full' : ''} style={{ width: `${Math.min(r.attended / top, 1) * 100}%` }} /></div>
      <div className="ladder">
        {rungs.map((g) => (
          <div className="rung" key={g.need + g.say} data-on={g.on || undefined}>
            <b>{halves(g.need)} days</b><span>{g.say}</span>
          </div>
        ))}
      </div>
      <div className={`motmsg ${r.unlocked && !r.missed.length ? 'good' : ''}`}>
        {r.unlocked
          ? `${lost}Earned: ${inr(r.tueBonus + r.bonus)}${ahead ? ' so far, if every Monday and Wednesday left is a full day' : ''}. Not added by the register.`
          : r.missed.length > 0
            ? ladderLine(r)
            : ahead
              ? `${ladderLine(r)}, with every Monday and Wednesday a full day.`
              : `Not earned: ${halves(r.attended)} days, Tuesday pay needed ${halves(r.need)}.`}
      </div>
    </div>
  )
}

/**
 * Everything still to pay this worker, line by line: wages from the register,
 * then Tuesday pay and the bonus from pay.js, which the register does not hold.
 */
function ToPay({ book, extra }) {
  const { r, tuesdayDays, ahead } = extra
  const wages = Math.max(0, book.closing)
  const total = wages + r.tueBonus + r.bonus
  const keptCount = tuesdayDays.filter((t) => t.state === 'kept').length
  const tueSay = r.enough
    ? `${r.tuesdaysPaid} of ${r.tuesdays} Tuesdays x ${inr(book.rate)}${r.lostTuesdays.length ? `, ${r.lostTuesdays.length} lost` : ''}`
    : `Not earned yet: ${halves(r.attended)} of ${halves(r.need)} days`
  const reached = r.steps.filter((s) => s.reached).at(-1)
  const bonusSay = r.bonus
    ? `${halves(r.attended)} days, the ${inr(r.bonus)} step${r.given ? ', given by the owner' : ''}`
    : r.enough && r.missed.length && reached
      ? 'Lost: a Monday or Wednesday was not a full day'
      : `Needs ${halves(r.steps[0].need)} days and every Monday and Wednesday`
  return (
    <div className="paysum paytopay" aria-label="Everything to pay">
      <div className="mgttl">Everything to pay</div>
      <div className="sumrow">
        <span>Wages owed<small>{book.closing < 0 ? `Advance left ${inr(-book.closing)}, nothing owed` : 'From the register'}</small></span>
        <b>{inr(wages)}</b>
      </div>
      <div className="sumrow">
        <span>Tuesday pay<small>{tueSay}</small></span>
        <b className="plus">+ {inr(r.tueBonus)}</b>
      </div>
      <div className="bnguards" aria-label="Tuesdays">
        {tuesdayDays.map((t) => (
          <span className="bnguard" key={t.day} data-state={t.state === 'kept' ? 'ok' : t.state === 'lost' ? 'miss' : undefined}>
            Tue {t.day} {t.state === 'kept' ? 'kept' : t.state === 'lost' ? 'lost' : 'ahead'}
          </span>
        ))}
      </div>
      <div className="sumrow">
        <span>Bonus<small>{bonusSay}</small></span>
        <b className="plus">+ {inr(r.bonus)}</b>
      </div>
      <div className="sumrow total" data-kind={total > 0 ? 'due' : 'zero'}>
        <span>To pay{ahead ? ', so far' : ''}{ahead ? <small>{keptCount} Tuesday{keptCount === 1 ? '' : 's'} gone by; the rest if every Monday and Wednesday left is a full day</small> : null}</span>
        <b>{inr(total)}</b>
      </div>
    </div>
  )
}
