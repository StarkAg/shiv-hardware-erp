/** The most numbers a card holds: what its one "Mob" line prints at a size that can be read. */
export const MOST_MOBILES = 3

type WithMobiles = { mobile?: string; otherMobiles?: string[] }

/** Every number on a card, the customer's own first; blanks and repeats left out. */
export const cardMobiles = (c?: WithMobiles | null): string[] =>
  [...new Set([c?.mobile, ...(c?.otherMobiles ?? [])].map((m) => String(m ?? '').trim()).filter(Boolean))]

/**
 * The customer as a card keeps them: the first number in `mobile`, as on every
 * card before, and the rest in `otherMobiles`, left off when there are none.
 */
export function withCardMobiles<T extends WithMobiles>(c: T): T & { mobile: string } {
  const { otherMobiles: _others, ...rest } = c
  const [mobile = '', ...more] = cardMobiles(c)
  return { ...rest, mobile, ...(more.length ? { otherMobiles: more } : {}) } as T & { mobile: string }
}
