import type { GuaranteeDocument } from './types'

/**
 * The digital copy of a guarantee card that goes to the customer: which back
 * design it has, and the words and link sent with it.
 */

/** One of the shop's card backs (src/features/guarantee/cardBacks.json). */
export type CardBack = { name: string; file: string; thumb: string; years: number | null }

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
/** "Signature 10Yrs" as the brand it stands for: "signature". */
const designBrand = (b: CardBack) => squash(b.name.replace(/\d+\s*yrs?\b/i, ''))

/** The period on the card: the longest of its lines. */
export const cardYears = (doc: GuaranteeDocument) =>
  Math.max(0, ...(doc.items ?? []).map((i) => Number(i.guaranteeYears) || 0))

/** The names to look for: the brand the card was priced under, then its lines'. */
const brandsOn = (doc: GuaranteeDocument, brand = '') =>
  [brand, ...(doc.items ?? []).map((i) => String(i.brandName ?? ''))].map(squash).filter((b) => b.length >= 3)

/**
 * The design that goes with a card: its brand and its years both. A brand's
 * design for another period is never taken: it would promise the wrong years.
 * Undefined when none fits, and staff pick it.
 */
export function backForCard(doc: GuaranteeDocument, backs: CardBack[], brand = ''): CardBack | undefined {
  const years = cardYears(doc)
  const fits = backs.filter((b) => b.years === years || b.years == null)
  for (const name of brandsOn(doc, brand)) {
    const found = fits
      .filter((b) => name.startsWith(designBrand(b)) || designBrand(b).startsWith(name))
      .sort((a, b) => designBrand(b).length - designBrand(a).length)[0]
    if (found) return found
  }
  return undefined
}

/** What a pick of staff's is remembered under: the next card of this brand and period starts with it. */
export const backMemoryKey = (doc: GuaranteeDocument, brand = '') =>
  `shiv-counter:card-back:${brandsOn(doc, brand)[0] ?? ''}|${cardYears(doc)}`

/** The words under the card's picture. No link for an old card that has no secret: it would not open. */
export function copyMessage(doc: GuaranteeDocument, link: string): string {
  const name = doc.customer?.name?.trim()
  return [
    `${name ? `${name}, this` : 'This'} is the digital copy of your guarantee card ${doc.number} from Shiv Hardware.`,
    ...(link ? [`Check that it is genuine, or make a claim, here:\n${link}`] : []),
  ].join('\n\n')
}
