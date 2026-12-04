/** The shutter time, read in this phone's own time (India time in the shop). */
export const timeOf = (ms) =>
  new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })

export const rupees = (n) => `Rs ${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
