/** A percent as typed ("2.5"), or 0 when it is not one between 0 and 100. */
export const readPercent = (typed: string) => {
  const n = Number(typed)
  return n > 0 && n <= 100 ? n : 0
}

/** The commission on a bill's total, to the rupee. */
export const commissionOn = (total: number, percent: string) => Math.round((Number(total) || 0) * readPercent(percent) / 100)
