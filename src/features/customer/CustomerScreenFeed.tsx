import { Component, useEffect, useRef, useState, type ReactNode } from 'react'
import { useQuery } from 'convex/react'
import { anyApi } from 'convex/server'
import { setCustomerScreenOpen, SCREEN_GONE_MS } from '../../lib/customerDisplay'
import { deviceId } from '../../lib/device'

/**
 * Drawn inside the bill form on a POS: knows whether the customer screen
 * (#/customer) is open on some other device, a phone or tablet facing the
 * customer, and says so to lib/customerDisplay, which sends the bill there only
 * then (owner, 19 Dec 2026). Listening only while a bill form is open.
 */
function Watch() {
  const rows = useQuery(anyApi.customerScreen.screens, {}) as { device: string; at: number }[] | undefined
  // When each screen's sign of life reached this device: its own clock may be
  // wrong by more than a screen's silence.
  const heard = useRef(new Map<string, { at: number; here: number }>())
  const [, tick] = useState(0)
  useEffect(() => {
    const every = setInterval(() => tick((n) => n + 1), 15_000)
    return () => clearInterval(every)
  }, [])

  let open: boolean | null = null
  if (rows) {
    const now = Date.now()
    open = rows.some(({ device, at }) => {
      // This device's own second display gets the bill without the cloud.
      if (device === deviceId()) return false
      const last = heard.current.get(device)
      if (last && last.at !== at) { heard.current.set(device, { at, here: now }); return true }
      if (!last) heard.current.set(device, { at, here: at })
      return now - heard.current.get(device)!.here < SCREEN_GONE_MS
    })
  }
  useEffect(() => { setCustomerScreenOpen(open) }, [open])
  return null
}

/** A cloud fault must never take the bill form with it. */
class QuietFail extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { setCustomerScreenOpen(null) }
  render() { return this.state.failed ? null : this.props.children }
}

export const CustomerScreenFeed = () => <QuietFail><Watch /></QuietFail>
