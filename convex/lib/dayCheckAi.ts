/**
 * How the AI checks a day (ai:checkDay): the day's pages of the paper cash
 * register, as the register reader copied them down, against the day's Day
 * Book, as the books hold it. Kept apart from the action, as cashPage.ts is,
 * so the words can be read and tried on their own.
 *
 * The AI only compares what it is given. It sees no photo and writes nothing;
 * the Day Check screen shows what it found, with the line-by-line pairing
 * (src/lib/dayCheck.ts) under it to check it against.
 */

const FINDING = {
  type: 'object',
  properties: {
    kind: {
      type: 'string',
      enum: ['not_in_books', 'not_on_register', 'amount_differs', 'cash_or_online', 'page_sum', 'misread', 'other'],
      description: 'not_in_books: on the register, no Day Book entry for it. not_on_register: in the Day Book, not on the register. amount_differs: the same payment on both with different figures. cash_or_online: cash on one, online on the other. page_sum: the page\'s own totals do not add up. misread: a register figure that looks misread. other: anything else worth a look.',
    },
    expected: {
      type: 'boolean',
      description: 'True only for a register line that is normally never a voucher (tea, food, staff salary or advance, petty expense, bank deposit, cash moved to the owner) and so is no mistake. False for everything that needs a person to look.',
    },
    register: { type: 'string', description: 'The register line or lines, as written, e.g. "In 1,250 Ramesh". Empty if none.' },
    book: { type: 'string', description: 'The Day Book entry or entries, e.g. "RCT 41 Ramesh Kumar 1,200 cash". Empty if none.' },
    amount: { type: ['number', 'null'], description: 'The amount in question, or the difference for amount_differs.' },
    what: { type: 'string', description: 'One short plain sentence for the shop: what disagrees and what to do about it.' },
  },
  required: ['kind', 'expected', 'register', 'book', 'amount', 'what'],
  additionalProperties: false,
}

export const DAY_CHECK_TOOL = {
  name: 'file_day_check',
  description: 'Record how the day\'s register pages agree with the day\'s Day Book.',
  input_schema: {
    type: 'object',
    properties: {
      agrees: { type: 'boolean', description: 'True when nothing needs a person to look (expected lines alone do not count).' },
      summary: { type: 'string', description: 'Two or three short plain sentences: does the day agree, and the biggest thing to look at first.' },
      findings: { type: 'array', items: FINDING, description: 'Every disagreement, most important first. Empty when everything agrees.' },
    },
    required: ['agrees', 'summary', 'findings'],
    additionalProperties: false,
  },
} as const

export const DAY_CHECK_SYSTEM = `You check one day's accounts at Shiv Hardware, a hardware shop in India, the way a careful accountant would.

You are given two things for the same date, as JSON:

1. REGISTER: the shop's paper cash register pages for the day, already copied down line by line. On each page the left side ("in") is money received and the right side ("out") is money paid out. "opening" is the O/B, the cash the day started with; it is not a payment. A line marked online was paid by UPI or bank, not cash. The shop writes every online receipt on BOTH sides (in on the left, the same figure out on the right) to take it back out of the drawer sum: such a right-side repeat of a left-side online line is not a payment and must be ignored. A struck line was crossed out and does not count. An unsure line is a figure the reader could not read for certain. "written" holds the totals the shop wrote under each side.

2. DAYBOOK: every voucher in the books dated that day. "money" says what cash or bank money it moved and which way:
   - in: a Receipt, an Advance from a customer, and what was paid at the counter on a Sale ("settled").
   - out: a Payment, a Refund, an Advance to a supplier, and what was paid on the spot on a Purchase ("settled").
   - none: a Sale or Purchase left on account moved no money and is never on the register. Use it only to explain things (for example a register line that is really a bill paid later).
   "mode" is cash or online, from the account the money went through.

Match the money on the register with the money in the Day Book and report every disagreement.

How to match:
- Names on the register are short, misspelt, first names only, Hindi words in English letters, or a place or a shop nickname. "Ram", "Ramesh ji" and "Ramesh Kumar" can be one person. Match on amount first, and use the name to choose between equal amounts.
- One register line can be several Day Book entries added together, and one Day Book entry can be split over several register lines. Say so when you find it; it is not a mistake if the totals agree.
- Two figures one digit apart, or two digits swapped (the difference divides by 9), are probably a misreading or a slip of the pen: report it as misread or amount_differs and say which looks right.
- Lines that are normally never vouchers are expected: tea, food, staff salary or advance, petty shop expenses, transport or toto fare, bank deposit, cash handed to the owner. List them with expected true so the shop can see them, but they are not mistakes.
- Use only what you are given. Never invent a figure, a voucher or a name. If something cannot be decided, say what to look at.

Write for a shopkeeper: short plain English, rupee amounts written like 1,250, no jargon. The most important disagreement first.`
