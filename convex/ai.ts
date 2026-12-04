"use node";

import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import { action } from "./lib/guarded";
import { internalAction } from "./_generated/server";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { CASH_PAGE_SYSTEM, CASH_PAGE_TOOL } from "./lib/cashPage";
import { DAY_CHECK_SYSTEM, DAY_CHECK_TOOL } from "./lib/dayCheckAi";
import { aiClient, aiKey } from "./lib/claude";

/**
 * Read through MeshAPI, which speaks Anthropic's own /v1/messages and fronts
 * several providers — so the official SDK is still the client, just pointed
 * elsewhere, and model ids carry a provider prefix.
 *
 * Two things it does not do that the first-party API does:
 *   - `output_config` structured outputs are accepted and then ignored, so the
 *     schema is enforced with a forced tool call instead. Silently returning
 *     prose where JSON was asked for is worse than an error, so this is not
 *     something to leave to chance.
 *   - no prompt caching, so the system prompt is sent whole each time.
 */
// No trailing /v1 — the SDK adds `/v1/messages` itself.
const MODEL = process.env.MESH_VISION_MODEL ?? "anthropic/claude-sonnet-5";

/**
 * What a photograph actually is, read from its first bytes.
 *
 * Every image was being declared as JPEG because that is what the phone's
 * camera produces — and the model refuses an image whose declared type is not
 * the type it turns out to be, so a single PNG failed the read outright. The
 * bytes are the only honest answer: a scanner, a screenshot, a file dragged in
 * from a desktop and a photo pasted from a chat are all different formats
 * arriving through the same door.
 *
 * The four the model accepts are the four recognised here; anything else is
 * called a JPEG and left to fail with the model's own message rather than a
 * guess of mine.
 */
function imageType(bytes: Buffer): "image/jpeg" | "image/png" | "image/gif" | "image/webp" {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes.length >= 6 && bytes.subarray(0, 6).toString("ascii").startsWith("GIF8")) {
    return "image/gif";
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return "image/jpeg";
}

/** One page, fetched and described the way the model needs it. */
async function fetchImage(url: string): Promise<{ data: string; media_type: ReturnType<typeof imageType> }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not fetch the photo (${res.status})`);
  const bytes = Buffer.from(await res.arrayBuffer());
  return { data: bytes.toString("base64"), media_type: imageType(bytes) };
}

/* ------------------------------------------------------------------ */
/* how many items a sale lists, for the WhatsApp sender                 */
/* ------------------------------------------------------------------ */

const ROWS_TOOL: Anthropic.Tool = {
  name: "count_items",
  description: "Say how many items this bill lists.",
  input_schema: {
    type: "object",
    properties: {
      items: {
        type: "integer",
        description: "How many goods are written on the bill: one per line of goods sold, a line run onto a second row counted once, a struck-out line not counted. Not the party's name, the date, the bill number, totals, fare or carriage, payment, phone numbers or signatures.",
      },
    },
    required: ["items"],
    additionalProperties: false,
  },
};

/**
 * How many items a sale bill lists, read from its photo. A new customer's
 * first bill of one or two items is not sent on WhatsApp (the owner, 4 Dec
 * 2026), and nothing else records the count: a sale is filed as one amount.
 * whatsapp-bills asks for it only for such a first bill, of one page.
 */
export const itemRows = action({
  args: { voucherId: v.id("vouchers") },
  handler: async (ctx, { voucherId }): Promise<{ rows: number }> => {
    const urls: string[] = await ctx.runQuery(internal.billWhatsApp.billPhotos, { voucherId });
    if (!urls.length) throw new Error("This bill has no photo");
    const pages = [];
    for (const url of urls.slice(0, 4)) pages.push(await fetchImage(url));
    if (!aiKey()) throw new Error("no api key");
    const response = await aiClient().messages.create({
      model: MODEL,
      max_tokens: 200,
      tools: [ROWS_TOOL],
      tool_choice: { type: "tool", name: "count_items" },
      messages: [{
        role: "user",
        content: [
          ...pages.map((page) => ({
            type: "image" as const,
            source: { type: "base64" as const, media_type: page.media_type, data: page.data },
          })),
          {
            type: "text" as const,
            text: `A handwritten sale bill from a hardware shop${pages.length > 1 ? `, ${pages.length} pages` : ""}. How many items does it list?`,
          },
        ],
      }],
    });
    const call = response.content.find((b) => b.type === "tool_use") as Anthropic.ToolUseBlock | undefined;
    const rows = Number((call?.input as { items?: unknown } | undefined)?.items);
    if (!Number.isInteger(rows) || rows < 0) throw new Error("The items could not be counted");
    return { rows };
  },
});

const BILL_TOOL: Anthropic.Tool = {
  name: "file_bill",
  description: "Record what this slip says, field by field.",
  input_schema: {
    type: "object",
    properties: {
      kind: { type: "string", enum: ["sale", "purchase", "receipt", "payment", "unclear"] },
      party: { type: "string" },
      place: { type: "string" },
      date: { type: "string" },
      refNo: { type: "string" },
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            desc: { type: "string" },
            qty: { type: "string" },
            rate: { type: "string" },
            amount: { type: ["number", "null"] },
          },
          required: ["desc", "qty", "rate", "amount"],
          additionalProperties: false,
        },
      },
      total: { type: ["number", "null"] },
      goodsReturn: { type: ["number", "null"] },
      carriedForward: { type: ["number", "null"] },
      isContinuation: { type: "boolean" },
      paid: { type: ["number", "null"] },
      paidBy: { type: "string" },
      marks: { type: "string" },
      settlement: { type: "string", enum: ["on_account", "settled", "unknown"] },
      notes: { type: "string" },
      confidence: { type: "number" },
    },
    required: [
      "kind", "party", "place", "date", "refNo", "items",
      "total", "goodsReturn", "carriedForward", "isContinuation", "paid", "paidBy",
      "marks", "settlement", "notes", "confidence",
    ],
    additionalProperties: false,
  } as any,
};

const SYSTEM = `You read handwritten counter slips for a hardware shop in Ramgarh, Jharkhand, and turn them into ledger entries.

What these slips look like:
- One party per slip, written at the top, usually "M/s <name> jee" with the locality after a comma. Names are Indian; the honorific "jee"/"ji" is part of how they are written, not a surname.

A slip with NO NAME at the top is not a nameless customer — it is the second
sheet of somebody else's bill, and the first sheet is elsewhere in the pile:
- Say so with isContinuation: true, and leave party empty rather than guessing
  or answering UNKNOWN.
- Such a sheet opens with a figure carried over from the bottom of the first
  sheet. Put that opening figure in carriedForward. It is what identifies the
  bill this belongs to — the first sheet's total is the same number.
- carriedForward is not a sale. Do not add it into the item lines.

When several pages are given they are ONE bill, front to back:
- The party is written at the top of the FIRST page only. Later pages carry more item lines, a carried-forward total, and any payment — often after a "P.T.O". Never answer UNKNOWN for the party when an earlier page names them.
- A figure at the top of a later page that repeats the bottom of the earlier one is a carried-forward total, not a second sale. Count it once.
- total is the final figure on the LAST page, after everything carried forward, any goods return and any payment shown.

Whose slip is it? This matters more than anything else on the page:
- SHIV HARDWARE (also written Shiv H/Ware, Shiv Hardware Store, M/s Shiv Hardware) IS THIS SHOP. It is never the party. If you see it, it is either the letterhead of our own slip or the customer line on somebody else's.
- A slip on a PRINTED letterhead belonging to another business — a printed shop name, GSTIN, phone numbers across the top — is that business billing us. The party is the printed business, and kind is "purchase". The handwritten name under "Name" on such a slip is us, the buyer, and must be ignored.
- A slip on our own pad or plain paper, with the customer written in by hand at the top, is us billing them: the party is that handwritten name, and kind is "sale".
- A date at the top right, written like 12/8/26 or 13-8-26. The year is 2026 and the financial year runs April to March.
- Item lines: description, quantity, sometimes a rate, and an amount in the right-hand column. Sizes appear as 12mm, 8x4, 19x20x6, 6". Common goods: hinges, aldrops, handles, telescopic channels, tower bolts, Fevicol, screws, plywood, laminate, glass.
- A total, usually underlined at the bottom right.
- "GR" written against a line means GOODS RETURN: that stock came back, so its value is subtracted, not added. A slip reading 960, then GR 720, is a bill of 240 — the shop is owed the net, never the gross and never the returned figure on its own. Put the returned value in goodsReturn and the net in total.
- Underneath a net total there is often a payment and then what is left: 240, then 200, then 40 means 200 was handed over and 40 is still owed. Put what was handed over in paid. Where nothing was paid, paid is null.
- Slips that say "Received <amount>" with a PAID stamp are money coming in, not goods going out.

The two marks that decide what happens to a slip:
- A circled "O/A" means ON ACCOUNT. This customer keeps a running account with the shop — the sale goes on their ledger and stays owing until they pay. settlement: "on_account".
- A PAID stamp (often red, usually with a date) means the bill is closed: the goods went out and the money came in, in full, at the same time. Nothing is left owing. settlement: "settled".
- If neither mark is there, or you cannot make it out, settlement: "unknown" — do not guess, someone will look.
- A slip can carry BOTH an O/A circle and a PAID stamp. That is a part payment on a running account, not a closed bill: settlement stays "on_account", and what was handed over goes in paid.
- Circled initials that are not O/A are the writer signing the slip, not an instruction. Put whatever mark you see in "marks", exactly as written.

Rules:
- Read the amounts column exactly. These are rupees; never invent a digit you cannot see, and never round.
- If a figure is genuinely unreadable, use null rather than a guess.
- kind: "sale" when goods go out to a customer, "receipt" when money comes in from one, "purchase" when goods come in from a supplier, "payment" when money goes out. Use "unclear" if you cannot tell.
- date: return as YYYY-MM-DD. A slip marked 12/8/26 is 2026-08-12 (day first).
- carriedForward: the figure brought over from a previous sheet, when this
  sheet opens with one; null otherwise.
- total: the value of the GOODS ON THIS BILL — the sum of the lines, net of any goods return. It is the bill, not the balance. Never subtract a payment from it: a bill of 113,086 with 80,000 handed over still has total 113,086, paid 80,000. The figure left at the bottom of the slip after a payment is what remains owing, and it is not the total.
- goodsReturn: the value returned, when a GR line appears; null otherwise.
- paid: the amount handed over on this slip, when the slip shows one; null otherwise. Do not assume the total was paid because a PAID stamp is present — read the figures. If you can see a payment anywhere on the slip — a figure struck off the total, a line reading "paid", a balance carried below — it belongs in this field. Writing it into notes instead of paid is a failure: notes are not read by the books.
- Where a payment leaves a balance, settlement is "on_account", whatever stamp is on the page. A PAID stamp beside a written balance means part paid, not closed.
- notes: one short line at most — a plain description of what was bought or sold, the kind of thing that goes in a ledger narration. Do not describe the handwriting or speculate about what the items might be. Leave it empty rather than padding it.
- confidence: 0 to 1, your honest read on whether this needs a human to check it.

Nothing you return is posted to the books. A person reads every one of these and approves it first, so say what you actually see and flag what you are unsure of rather than producing something tidy.

You will be shown what this shop has already corrected. Follow it - it is the shop's own knowledge of its handwriting and its customers, and it outranks your first instinct.`;

export const read = action({
  args: { inboxId: v.id("inbox") },
  handler: async (ctx, { inboxId }): Promise<{ ok: boolean; error?: string }> => {
    const started = Date.now();
    await ctx.runMutation(internal.review.markReading, { inboxId });

    try {
      const photo = await ctx.runQuery(internal.review.photoUrls, { inboxId });
      if (!photo) throw new Error("That photo is no longer in the inbox");

      const pageData = [];
      for (const url of photo.pages) pageData.push(await fetchImage(url));

      const [ledgers, lessons] = await Promise.all([
        ctx.runQuery(internal.review.partyNames, {}),
        ctx.runQuery(internal.review.activeLessons, {}),
      ]);

      const apiKey = aiKey();
      if (!apiKey) throw new Error("no api key");
      const client = aiClient();

      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 8000,
        system: SYSTEM,
        tools: [BILL_TOOL],
        tool_choice: { type: "tool", name: "file_bill" },
        messages: [
          {
            role: "user",
            content: [
              ...pageData.map((page) => ({
                type: "image" as const,
                source: {
                  type: "base64" as const,
                  media_type: page.media_type,
                  data: page.data,
                },
              })),
              {
                type: "text" as const,
                text: [
                  "Accounts already open in this shop's books. These slips are handwritten, so the same customer turns up spelled several ways — Nilesh and Nitesh are one pen-stroke apart and are the same shop. When the name on the slip is plainly one of these people, return that account's spelling exactly as listed.",
                  "",
                  "What makes it the same person is the NAME. Sanjay Prasad and Vishal Prasad are two customers, not one badly written one, and no amount of shared surname or shared village joins them. Read the given name; if it is a different given name, it is a different person and you return what is written on the slip, even when the rest of the line matches an account here exactly.",
                  "The locality after the comma never makes a match — it only confirms one already made on the name. Two people in Chainpur are still two people.",
                  "Where a name is struck out and rewritten, the rewritten one is the customer.",
                  "Return the name as written whenever it matches nobody here. A name this shop does not recognise is a new customer or a misreading, and either is easier to fix at the counter than a bill filed to the wrong man's account:",
                  ledgers.map((l: string) => `  - ${l}`).join("\n") || "  (none yet)",
                  "",
                  lessons.length
                    ? ["What this shop has corrected before:", ...lessons.map((l: string) => `  - ${l}`)].join("\n")
                    : "",
                  "",
                  pageData.length > 1
                    ? `This is one bill of ${pageData.length} pages. Read them together and return a single entry.`
                    : "Read this slip.",
                ].join("\n"),
              },
            ],
          },
        ],
      });

      const call = response.content.find((b) => b.type === "tool_use");
      if (!call) throw new Error("The reader did not fill the form in");
      const draft = (call as Anthropic.ToolUseBlock).input;

      await ctx.runMutation(internal.review.saveReading, {
        inboxId,
        draft,
        model: MODEL,
        ms: Date.now() - started,
      });
      return { ok: true };
    } catch (err: any) {
      const message =
        err?.status === 401 || /no api key|api[_ ]?key|authentication/i.test(err?.message ?? "")
          ? "No key on the deployment — run: npx convex env set --prod ANTHROPIC_API_KEY <key>"
          : err?.message ?? String(err);
      await ctx.runMutation(internal.review.failReading, { inboxId, error: message });
      return { ok: false, error: message };
    }
  },
});

/**
 * A page of the paper cash register, copied down for Check a page in the Cashier.
 * The photo is not kept and nothing is written: the Cashier checks the sums and
 * adds the lines, in the cash book only, when somebody says so.
 */
export const readCashPage = action({
  args: { data: v.string() },
  handler: async (_ctx, { data }): Promise<{ ok: boolean; page?: unknown; error?: string }> => {
    try {
      const apiKey = aiKey();
      if (!apiKey) throw new Error("no api key");
      const client = aiClient();
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 6000,
        system: CASH_PAGE_SYSTEM,
        tools: [CASH_PAGE_TOOL as Anthropic.Tool],
        tool_choice: { type: "tool", name: CASH_PAGE_TOOL.name },
        messages: [{
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: imageType(Buffer.from(data.slice(0, 32), "base64")), data } },
            { type: "text", text: "Read this page." },
          ],
        }],
      });
      const call = response.content.find((b) => b.type === "tool_use");
      if (!call) throw new Error("The reader did not fill the form in");
      return { ok: true, page: (call as Anthropic.ToolUseBlock).input };
    } catch (err: any) {
      const message =
        err?.status === 401 || /no api key|api[_ ]?key|authentication/i.test(err?.message ?? "")
          ? "No key on the deployment — run: npx convex env set --prod ANTHROPIC_API_KEY <key>"
          : err?.message ?? String(err);
      return { ok: false, error: message };
    }
  },
});

/**
 * The Day Check's AI step (src/features/daycheck/DayCheck.tsx): one day's
 * register pages, as already read, against the day's Day Book, as the screen
 * already has it. Sent as text, no photos. Nothing is read from or written to
 * the books here: it only says where the two disagree (lib/dayCheckAi.ts).
 */
export const checkDay = action({
  args: { date: v.string(), register: v.any(), daybook: v.any() },
  handler: async (_ctx, { date, register, daybook }): Promise<{ ok: boolean; report?: unknown; error?: string }> => {
    try {
      const apiKey = aiKey();
      if (!apiKey) throw new Error("no api key");
      const client = aiClient();
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 6000,
        system: DAY_CHECK_SYSTEM,
        tools: [DAY_CHECK_TOOL as unknown as Anthropic.Tool],
        tool_choice: { type: "tool", name: DAY_CHECK_TOOL.name },
        messages: [{
          role: "user",
          content: `DATE: ${date}

REGISTER:
${JSON.stringify(register)}

DAYBOOK:
${JSON.stringify(daybook)}

Check this day.`,
        }],
      });
      const call = response.content.find((b) => b.type === "tool_use");
      if (!call) throw new Error("The checker did not fill the form in");
      return { ok: true, report: (call as Anthropic.ToolUseBlock).input };
    } catch (err: any) {
      const message =
        err?.status === 401 || /no api key|api[_ ]?key|authentication/i.test(err?.message ?? "")
          ? "No key on the deployment — run: npx convex env set --prod ANTHROPIC_API_KEY <key>"
          : err?.message ?? String(err);
      return { ok: false, error: message };
    }
  },
});

/** Read a cashier photo into Bill Flow's review draft. Nothing is posted here. */
export const readFlow = action({
  args: { id: v.id('billFlows') },
  handler: async (ctx, { id }): Promise<{ ok: boolean; error?: string }> => {
    await ctx.runMutation(internal.billFlow.beginReading, { id });
    try {
      const urls = await ctx.runQuery(internal.billFlow.photoUrls, { id });
      const pages = [];
      for (const url of urls) pages.push(await fetchImage(url));
      const apiKey = aiKey();
      if (!apiKey) throw new Error('Photo reader is not configured.');
      const client = aiClient();
      const response = await client.messages.create({
        model: MODEL, max_tokens: 8000, system: SYSTEM,
        tools: [BILL_TOOL], tool_choice: { type: 'tool', name: 'file_bill' },
        messages: [{ role: 'user', content: [
          ...pages.map(page => ({ type: 'image' as const, source: {
            type: 'base64' as const, media_type: page.media_type, data: page.data,
          } })),
          { type: 'text' as const, text: `Read these ${pages.length} page(s) as one bill or receipt. Return a draft for human review. It may be a customer sale, supplier purchase, receipt, payment, or goods received without an amount. Do not invent a price or infer that photographed money was paid twice.` },
        ] }],
      });
      const call = response.content.find(block => block.type === 'tool_use');
      if (!call) throw new Error('The reader did not fill the form in.');
      await ctx.runMutation(internal.billFlow.saveReading, { id, draft: (call as Anthropic.ToolUseBlock).input });
      return { ok: true };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      await ctx.runMutation(internal.billFlow.saveReading, { id, error });
      return { ok: false, error };
    }
  },
});

/**
 * Reads a chunk of the pile, four bills at a time.
 *
 * Deliberately not the whole pile in one call: a hundred bills at a dozen
 * seconds each would outlast the time an action is allowed to run, and lose
 * everything it had done. The screen calls this over and over until the pile
 * is empty, so a long run is just a series of short ones and stopping halfway
 * keeps whatever was read.
 */
export const readPending = action({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }): Promise<{ started: number }> => {
    const waiting: string[] = await ctx.runQuery(api.review.unread, {
      limit: limit ?? 10,
    });
    await inLanes(ctx, waiting);
    return { started: waiting.length };
  },
});

/**
 * Reads bills that have already been read, once the instructions have changed.
 *
 * A correction taught today does nothing for the slips read yesterday — their
 * drafts were written under the old rules and sit in the queue still saying
 * the gross where a goods return was taken off, or naming this shop as the
 * party. Putting them back through the reader applies every rule since, in one
 * pass, and costs a fresh read of each bill.
 *
 * Chunked for the same reason as readPending, and `before` is fixed by the
 * caller at the start of a run: each bill re-read is stamped with the time it
 * finished, so it falls out of the next chunk and the loop reaches an end.
 * Whatever has been re-read when a run is stopped halfway is already saved.
 */
export const readAgain = action({
  args: { before: v.number(), limit: v.optional(v.number()) },
  handler: async (ctx, { before, limit }): Promise<{ started: number }> => {
    const waiting: string[] = await ctx.runQuery(api.review.stale, {
      before,
      limit: limit ?? 10,
    });
    await inLanes(ctx, waiting);
    return { started: waiting.length };
  },
});

/**
 * Four bills at a time down the same list. Four because the reader takes a
 * dozen seconds a bill and the pile is hundreds long, and because rather more
 * than four at once is how a rate limit is met.
 */
async function inLanes(ctx: any, ids: string[]) {
  const LANES = 4;
  let cursor = 0;
  const lanes = Array.from({ length: Math.min(LANES, ids.length) }, async () => {
    while (cursor < ids.length) {
      const next = ids[cursor++];
      await ctx.runAction(api.ai.read, { inboxId: next as any });
    }
  });
  await Promise.all(lanes);
}

/* ------------------------------------------------------------------ */
/* the voucher queue: the whole bill, but one amount, not its lines    */
/* ------------------------------------------------------------------ */

/**
 * The slip form without its item lines. The Counter enters a bill from the
 * voucher queue as one amount, so reading every line would cost time and
 * money for boxes nobody fills.
 */
const VOUCHER_TOOL: Anthropic.Tool = (() => {
  const schema = BILL_TOOL.input_schema as any;
  const { items: _items, ...properties } = schema.properties;
  return {
    name: "file_voucher",
    description: "Record what this bill says: whose it is, what kind, the date, the bill number and the figures. No item lines.",
    input_schema: {
      ...schema,
      properties,
      required: (schema.required as string[]).filter((k) => k !== "items"),
    },
  };
})();

/**
 * Reads one bill waiting in the voucher queue, all its pages, as soon as the
 * phone has finished sending it (voucherInbox.add schedules this). What it
 * reads fills the Counter's form when the photo is opened; nothing is saved
 * to the books from here.
 */
export const readVoucher = internalAction({
  args: { groupId: v.string(), force: v.optional(v.boolean()) },
  handler: async (ctx, { groupId, force }): Promise<void> => {
    const started: { pages: string[] } | null = await ctx.runMutation(internal.voucherInbox.startRead, { groupId, force });
    if (!started) return;
    try {
      const pageData = [];
      for (const url of started.pages) pageData.push(await fetchImage(url));
      const [ledgers, lessons] = await Promise.all([
        ctx.runQuery(internal.review.partyNames, {}),
        ctx.runQuery(internal.review.activeLessons, {}),
      ]);
      const apiKey = aiKey();
      if (!apiKey) throw new Error("No key on the deployment — run: npx convex env set --prod ANTHROPIC_API_KEY <key>");
      const client = aiClient();
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 2000,
        system: SYSTEM,
        tools: [VOUCHER_TOOL],
        tool_choice: { type: "tool", name: "file_voucher" },
        messages: [{
          role: "user",
          content: [
            ...pageData.map((page) => ({
              type: "image" as const,
              source: { type: "base64" as const, media_type: page.media_type, data: page.data },
            })),
            {
              type: "text" as const,
              text: [
                "Accounts already open in this shop's books. Customers are under Sundry Debtors, suppliers under Sundry Creditors. When the name on the bill is plainly one of these, return that account exactly as listed. A different given name is a different person: return what is written.",
                ledgers.map((l: string) => `  - ${l}`).join("\n") || "  (none yet)",
                "",
                lessons.length ? ["What this shop has corrected before:", ...lessons.map((l: string) => `  - ${l}`)].join("\n") : "",
                "",
                "The shop enters this bill as ONE amount, so no item lines are wanted. Read whose bill it is, the kind, the date, the bill number (refNo: the printed or written bill/invoice/slip number, empty if none), the total, any goods return, and what was paid.",
                pageData.length > 1 ? `This is one bill of ${pageData.length} pages. Read them together.` : "Read this bill.",
              ].join("\n"),
            },
          ],
        }],
      });
      const call = response.content.find((b) => b.type === "tool_use");
      if (!call) throw new Error("The reader did not fill the form in");
      await ctx.runMutation(internal.voucherInbox.saveRead, {
        groupId,
        pages: started.pages.length,
        draft: (call as Anthropic.ToolUseBlock).input,
      });
    } catch (err: any) {
      await ctx.runMutation(internal.voucherInbox.failRead, { groupId, error: err?.message ?? String(err) });
    }
  },
});

/**
 * The voucher form, with the decisions a settled bill must carry: which
 * account (or that the party is new) and why.
 */
const SETTLE_TOOL: Anthropic.Tool = (() => {
  const schema = VOUCHER_TOOL.input_schema as any;
  return {
    name: "settle_voucher",
    description: "Decide this bill so it can be posted: its kind, its party, its date and its amount, with the reason.",
    input_schema: {
      ...schema,
      properties: {
        ...schema.properties,
        newParty: {
          type: "boolean",
          description: "True only when the party is plainly none of the listed accounts and a new account must be opened. False when party is one of the listed accounts.",
        },
        decision: {
          type: "string",
          description: "One short plain sentence for the shop: what you decided and why (e.g. 'Sharma Hardware is the listed account Sharma Hardware (Bhurkunda); a supplier bill, so a purchase').",
        },
      },
      required: [...(schema.required as string[]), "newParty", "decision"],
    },
  };
})();

/**
 * Day Check's AI step for the voucher queue (owner: "now do the voucher
 * queue"). A bill the first reading left unclear (its kind, its party not an
 * account, no date, no amount, or the read failed) is looked at again, with
 * the first reading, the accounts and which side each is on, and the day the
 * photo was taken, and decided: so Post all can post it. Nothing is posted
 * here; the decision is saved on the bill's reading, with its reason.
 */
export const settleVoucher = action({
  args: { groupId: v.string(), why: v.optional(v.string()) },
  handler: async (ctx, { groupId, why }): Promise<{ ok: boolean; error?: string }> => {
    const input = await ctx.runQuery(internal.voucherInbox.settleInput, { groupId });
    if (!input) return { ok: false, error: "This bill is no longer in the queue." };
    const started: { pages: string[] } | null = await ctx.runMutation(internal.voucherInbox.startRead, { groupId, force: true });
    if (!started) return { ok: false, error: "This bill has no photo left." };
    try {
      const pageData = [];
      for (const url of started.pages) pageData.push(await fetchImage(url));
      const shotOn = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(input.shotAt);
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(Date.now());
      const apiKey = aiKey();
      if (!apiKey) throw new Error("No key on the deployment — run: npx convex env set --prod ANTHROPIC_API_KEY <key>");
      const client = aiClient();
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 2500,
        system: SYSTEM,
        tools: [SETTLE_TOOL],
        tool_choice: { type: "tool", name: SETTLE_TOOL.name },
        messages: [{
          role: "user",
          content: [
            ...pageData.map((page) => ({
              type: "image" as const,
              source: { type: "base64" as const, media_type: page.media_type, data: page.data },
            })),
            {
              type: "text" as const,
              text: [
                "This bill was read once and could not be posted. Look at it again and DECIDE it, so the shop's books can take it without a person typing it in.",
                `Why it was held back: ${why || input.firstError || "unclear"}.`,
                `The first reading: ${JSON.stringify(input.first ?? {})}`,
                "",
                "Accounts open in the books, each with its side (a customer buys from the shop; a supplier sells to it):",
                input.accounts.map((a: string) => `  - ${a}`).join("\n") || "  (none yet)",
                "",
                "Decide:",
                "- kind: sale (the shop's bill to a customer), purchase (a supplier's bill to the shop), receipt (money a customer paid the shop) or payment (money the shop paid a supplier). Never unclear. A customer's bill is a sale or receipt, a supplier's a purchase or payment.",
                "- party: when the name on the bill is one of the listed accounts, allowing for short forms, spelling, a missing M/s or ji, a place written or not, return that account EXACTLY as listed (without the side) and newParty false. A different given name, or a different business, is a different party. When it is plainly none of them, return the name properly written and newParty true.",
                `- date: the date written on the bill. If none is written, use ${shotOn}, the day the photo was taken. Never after ${today}.`,
                "- total and paid: as written. If the amount truly cannot be read, leave total null and say so in decision.",
                "- decision: one short sentence on what you decided and why.",
                pageData.length > 1 ? `This is one bill of ${pageData.length} pages. Read them together.` : "",
              ].join("\n"),
            },
          ],
        }],
      });
      const call = response.content.find((b) => b.type === "tool_use");
      if (!call) throw new Error("The AI did not fill the form in");
      const out = (call as Anthropic.ToolUseBlock).input as Record<string, unknown>;
      await ctx.runMutation(internal.voucherInbox.saveRead, {
        groupId,
        pages: started.pages.length,
        draft: out,
        settled: { newParty: out.newParty === true, note: String(out.decision ?? "") },
      });
      return { ok: true };
    } catch (err: any) {
      const message = err?.message ?? String(err);
      await ctx.runMutation(internal.voucherInbox.failRead, { groupId, error: message });
      return { ok: false, error: message };
    }
  },
});

/* ------------------------------------------------------------------ */
/* the name, and nothing else                                          */
/* ------------------------------------------------------------------ */

/**
 * Reading a backlog of unpriced slips asks the model one question: whose is
 * this? No items, no figures, no date — those are either not known yet or are
 * on the paper to be read when the bill is priced. A tool with one field costs
 * a fraction of the full form and comes back in about a second, which is what
 * makes confirming two thousand of them bearable.
 */
const NAME_TOOL: Anthropic.Tool = {
  name: "whose_bill",
  description: "Say which customer this slip belongs to.",
  input_schema: {
    type: "object",
    properties: {
      party: {
        type: "string",
        description: "The customer's name as it should be filed, or empty if unreadable.",
      },
      confidence: { type: "number" },
    },
    required: ["party", "confidence"],
    additionalProperties: false,
  },
};

const NAME_SYSTEM = `You read the customer's name off a handwritten shop slip from a hardware store in Jharkhand, India. That is the only thing asked of you.

What makes it the same person is the NAME. Sanjay Prasad and Vishal Prasad are two customers, not one badly written one, and no shared surname or shared village joins them. Read the given name; a different given name is a different person.

The locality after a comma never makes a match — it only confirms one already made on the name. Two people in Chainpur are still two people.

Where a name is struck out and rewritten, the rewritten one is the customer.

Return the name exactly as written when it matches nobody in the shop's list. An unrecognised name is a new customer or a misreading, and either is easier to fix at the counter than a bill filed to the wrong man's account.

Return an empty party rather than a guess when you genuinely cannot read it. Somebody will look at it. confidence is 0 to 1, your honest read on whether this needs checking.`;

/** Reads one slip for its customer's name and saves it as that bill's draft. */
export const readName = action({
  args: { inboxId: v.id("inbox") },
  handler: async (ctx, { inboxId }): Promise<{ ok: boolean; error?: string }> => {
    const started = Date.now();
    await ctx.runMutation(internal.review.markReading, { inboxId });

    try {
      const photo = await ctx.runQuery(internal.review.photoUrls, { inboxId });
      if (!photo) throw new Error("That photo is no longer in the inbox");

      // Only the first sheet: the name is on the front of a bill, and pulling
      // three pages through the model to read one line is paying for nothing.
      const page = await fetchImage(photo.pages[0]);

      const ledgers: string[] = await ctx.runQuery(internal.review.partyNames, {});

      const apiKey = aiKey();
      if (!apiKey) throw new Error("no api key");
      const client = aiClient();

      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 300,
        system: NAME_SYSTEM,
        tools: [NAME_TOOL],
        tool_choice: { type: "tool", name: "whose_bill" },
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image" as const,
                source: { type: "base64" as const, media_type: page.media_type, data: page.data },
              },
              {
                type: "text" as const,
                text: [
                  "Accounts already open in this shop's books. These slips are handwritten, so the same customer turns up spelled several ways — Nilesh and Nitesh are one pen-stroke apart and are the same shop. When the name on the slip is plainly one of these people, return that account's spelling exactly as listed.",
                  ledgers.map((l) => `  - ${l}`).join("\n") || "  (none yet)",
                  "",
                  "Whose slip is this?",
                ].join("\n"),
              },
            ],
          },
        ],
      });

      const call = response.content.find((b) => b.type === "tool_use");
      if (!call) throw new Error("The reader did not answer");
      const draft = (call as Anthropic.ToolUseBlock).input;

      await ctx.runMutation(internal.review.saveReading, {
        inboxId,
        draft,
        model: MODEL,
        ms: Date.now() - started,
      });
      return { ok: true };
    } catch (err: any) {
      const message =
        err?.status === 401 || /no api key|api[_ ]?key|authentication/i.test(err?.message ?? "")
          ? "No key on the deployment — run: npx convex env set --prod ANTHROPIC_API_KEY <key>"
          : err?.message ?? String(err);
      await ctx.runMutation(internal.review.failReading, { inboxId, error: message });
      return { ok: false, error: message };
    }
  },
});

/**
 * Keeps a few names read ahead of whoever is naming.
 *
 * Called by the naming screen as it works, so the guess for the next slip is
 * usually already there by the time it comes up and nobody watches a spinner.
 * Small batches on purpose — a long run is a series of short ones, and stopping
 * halfway keeps everything it had done.
 */
export const readNamesAhead = action({
  args: { stack: v.optional(v.string()), limit: v.optional(v.number()) },
  handler: async (ctx, { stack, limit }): Promise<{ started: number }> => {
    const waiting: string[] = await ctx.runQuery(api.filing.unreadAhead, {
      stack,
      limit: limit ?? 4,
    });
    await Promise.all(
      waiting.map((inboxId) =>
        ctx.runAction(api.ai.readName, { inboxId: inboxId as Id<"inbox"> })
      )
    );
    return { started: waiting.length };
  },
});

/* ------------------------------------------------------------------ */
/* the customer's numbers, and nothing else                            */
/* ------------------------------------------------------------------ */

/**
 * The counter writes the customer's mobile, and often the Aadhaar, on the bill
 * itself. Read off the photo as it is attached, they save typing two long
 * numbers — and a sale bill with no mobile is held back from WhatsApp.
 *
 * The reader returns what is written and nothing more; the bill screen decides
 * what fills a box (convex/lib/contactRead.ts), so a misread digit can only
 * ever reach an empty box with the reading shown beside it.
 */
const CONTACT_TOOL: Anthropic.Tool = {
  name: "customer_numbers",
  description: "Give the customer's name, phone and Aadhaar numbers exactly as written on the slip.",
  input_schema: {
    type: "object",
    properties: {
      phones: {
        type: "array",
        items: { type: "string" },
        description: "The customer's phone numbers, digits as written, '?' for any digit you cannot read. Empty when there is none.",
      },
      uids: {
        type: "array",
        items: { type: "string" },
        description: "The customer's 12-digit Aadhaar (UID) numbers, digits as written, '?' for any digit you cannot read. Empty when there is none.",
      },
      name: {
        type: "string",
        description: "The customer's name (a person or a firm, with its place if written), spelt as written. Empty when no name is written.",
      },
    },
    required: ["phones", "uids", "name"],
    additionalProperties: false,
  },
};

const CONTACT_SYSTEM = `You read a handwritten bill from a hardware shop in Ramgarh, Jharkhand, India, for three things: the customer's name, phone number and Aadhaar number, where the counter has written them on it.

- A phone number is ten digits, usually starting 6, 7, 8 or 9, often written near the customer's name, sometimes as "Mob", "Ph", "M" or with +91 in front. A customer may have two.
- An Aadhaar number is twelve digits, usually written in three groups of four, sometimes labelled "Aadhar", "Adhar", "UID" or "AD".
- Copy the digits exactly as written. Where a digit is genuinely unreadable, write ? in its place. Never fill in a digit you cannot see, never correct a number to make it look right, and never pad or drop digits to reach ten or twelve.
- Not the customer's: phone numbers printed on a letterhead, the shop's own numbers, GSTIN, bill or serial numbers, dates, quantities, sizes, rates and amounts.
- The name is who the bill is made out to, often after "M/s", "Name" or "Shri" near the top. Not the shop's own name or a brand printed on the pad, and not an item. Leave it empty when none is written; never guess one.
- Leave a list empty when there is no such number on the slip.`;

/** Reads one bill photo for the customer's numbers. */
export const readContact = action({
  args: {
    storageId: v.optional(v.id("_storage")),
    // A photo chosen from the computer, not yet uploaded: a JPEG, base64.
    jpeg: v.optional(v.string()),
  },
  handler: async (ctx, { storageId, jpeg }): Promise<{ ok: true; phones: string[]; uids: string[]; name: string } | { ok: false; error: string }> => {
    try {
      let page: { data: string; media_type: ReturnType<typeof imageType> }
      if (storageId) {
        const blob = await ctx.storage.get(storageId);
        if (!blob) throw new Error("That photo is no longer in storage");
        const bytes = Buffer.from(await blob.arrayBuffer());
        page = { data: bytes.toString("base64"), media_type: imageType(bytes) };
      } else if (jpeg) {
        page = { data: jpeg, media_type: imageType(Buffer.from(jpeg.slice(0, 32), "base64")) };
      } else {
        throw new Error("No photo given");
      }

      const apiKey = aiKey();
      if (!apiKey) throw new Error("no api key");
      const client = aiClient();

      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 300,
        system: CONTACT_SYSTEM,
        tools: [CONTACT_TOOL],
        tool_choice: { type: "tool", name: "customer_numbers" },
        messages: [
          {
            role: "user",
            content: [
              { type: "image" as const, source: { type: "base64" as const, media_type: page.media_type, data: page.data } },
              { type: "text" as const, text: "What are the customer's name, phone and Aadhaar numbers on this bill?" },
            ],
          },
        ],
      });

      const call = response.content.find((b) => b.type === "tool_use");
      if (!call) throw new Error("The reader did not answer");
      const input = (call as Anthropic.ToolUseBlock).input as { phones?: unknown; uids?: unknown; name?: unknown };
      const strings = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);
      return { ok: true, phones: strings(input.phones), uids: strings(input.uids), name: typeof input.name === "string" ? input.name : "" };
    } catch (err: any) {
      const message =
        err?.status === 401 || /no api key|api[_ ]?key|authentication/i.test(err?.message ?? "")
          ? "No key on the deployment — run: npx convex env set --prod ANTHROPIC_API_KEY <key>"
          : err?.message ?? String(err);
      return { ok: false, error: message };
    }
  },
});

/* ── Shiv Order: the doors on a counter bill, for the group ─────────────── */

const DOOR_ORDER_SYSTEM = `You read a handwritten counter bill from Shiv Hardware Store (India) and copy out the order lines, for the shop's WhatsApp group. Rates and amounts are never copied.

The bills are mostly doors. A door line looks like:
  x DDLNT 3DMT158  78 3/8 x 37 2/8  1pc   4489
  x AC 1.2mm  77 4/8 x 36 2/8  1pc  3167
The leading x or tick is the clerk's mark: ignore it. The last number on the line is the rate or amount: ignore it, and ignore the total at the foot.

For a door give:
- model: as the shop writes it in the group. "3DMT158" or "DDLNT 3DMT158" is "3D MT158"; "3D 138", "3D 110" stay; "AC 1.2mm", "AD 1.2mm" stay. Drop a finish or type code such as DDLNT, DDLN, DDLM in front of a 3D model. Keep the model's letters and figures exactly as written otherwise.
- height and width: the first size is the height (usually 66 to 84 inches), the second the width. Each is whole inches plus eighths of an inch. Fractions are written in eighths ("3/8", "2/8", "4/8", often small and raised beside the inches, like 78³/8). Keep eighths as eighths: 2/8 is 2, 4/8 is 4. Turn 1/4 into 2, 1/2 into 4, 3/4 into 6. No fraction is 0.
- pieces: the count, "1pc", "2 pc", "1 Pc". 1 when none is written.

Anything else on the bill (fittings, aldrops, handles, hinges, bolts, magnets, "fitting 7 item 2 set") is an "other" line: its words and its count with the unit as written ("10\\" Aldrop Acoslide - 4 set", "Door magnet - 4 pc"), never its rate.

party: who the bill is made out to, after "M/s" at the top, with the place ("M/S Rahul Bediya Ji, Kachudag"). Empty when none.

Copy what is written. Where a figure is hard to read, give your best reading and set unsure to true for that line; never leave a line out because it is hard. Lines crossed out or cancelled are left out. Keep the bill's order.`;

const DOOR_ORDER_TOOL = {
  name: "door_order",
  description: "The order lines read from the bill, without rates.",
  input_schema: {
    type: "object" as const,
    properties: {
      party: { type: "string" },
      lines: {
        type: "array",
        items: {
          type: "object",
          properties: {
            kind: { type: "string", enum: ["door", "other"] },
            model: { type: "string", description: "door: the model, e.g. 3D MT158" },
            height_inches: { type: "integer" },
            height_eighths: { type: "integer", minimum: 0, maximum: 7 },
            width_inches: { type: "integer" },
            width_eighths: { type: "integer", minimum: 0, maximum: 7 },
            pieces: { type: "integer", minimum: 1 },
            text: { type: "string", description: "other: the line as it should go, e.g. Door magnet - 4 pc" },
            unsure: { type: "boolean" },
          },
          required: ["kind", "unsure"],
        },
      },
    },
    required: ["party", "lines"],
  },
};

/**
 * MeshAPI sometimes hands the tool's answer back as JSON inside a string, even
 * as {"lines": "<the whole answer>"} (seen 19 Nov 2026). Take it out of however
 * many wrappers it came in.
 */
function unwrapDoorOrder(raw: unknown): { party?: unknown; lines?: unknown } {
  let x: any = raw;
  for (let i = 0; i < 4; i++) {
    if (typeof x === "string") {
      try { x = JSON.parse(x); continue; } catch { return {}; }
    }
    if (x && typeof x.lines === "string") {
      try {
        const inner = JSON.parse(x.lines);
        x = Array.isArray(inner) ? { ...x, lines: inner } : { ...x, ...inner };
        continue;
      } catch { return { party: x.party }; }
    }
    break;
  }
  return x && typeof x === "object" ? x : {};
}

/** Only well-formed lines go back to the phone. */
function cleanDoorLines(lines: unknown): unknown[] {
  if (!Array.isArray(lines)) return [];
  const int = (n: unknown, lo: number, hi: number, dflt: number) => {
    const v = Math.round(Number(n));
    return Number.isFinite(v) && v >= lo && v <= hi ? v : dflt;
  };
  const out: unknown[] = [];
  for (const l of lines as any[]) {
    if (!l || typeof l !== "object") continue;
    const unsure = Boolean(l.unsure);
    const model = typeof l.model === "string" ? l.model.trim().replace(/\s+/g, " ") : "";
    const h = int(l.height_inches, 1, 200, 0);
    const w = int(l.width_inches, 1, 200, 0);
    if (l.kind === "door" && model && h && w) {
      out.push({ kind: "door", model, h, h8: int(l.height_eighths, 0, 7, 0), w, w8: int(l.width_eighths, 0, 7, 0), qty: int(l.pieces, 1, 999, 1), unsure });
    } else {
      const text = typeof l.text === "string" && l.text.trim() ? l.text.trim() : model;
      if (text) out.push({ kind: "other", text, unsure });
    }
  }
  return out;
}

/** Reads a bill photo (a JPEG, base64) into door lines for Shiv Order. Nothing is kept. */
export const readDoorOrder = action({
  args: { jpeg: v.string() },
  handler: async (_ctx, { jpeg }): Promise<{ ok: true; party: string; lines: unknown[] } | { ok: false; error: string }> => {
    try {
      const apiKey = aiKey();
      if (!apiKey) throw new Error("no api key");
      const client = aiClient();
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 3000,
        system: DOOR_ORDER_SYSTEM,
        tools: [DOOR_ORDER_TOOL as Anthropic.Tool],
        tool_choice: { type: "tool", name: DOOR_ORDER_TOOL.name },
        messages: [{
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: imageType(Buffer.from(jpeg.slice(0, 32), "base64")), data: jpeg } },
            { type: "text", text: "Copy the order lines from this bill." },
          ],
        }],
      });
      const call = response.content.find((b) => b.type === "tool_use");
      if (!call) throw new Error("The reader did not answer");
      const input = unwrapDoorOrder((call as Anthropic.ToolUseBlock).input);
      return { ok: true, party: typeof input.party === "string" ? input.party : "", lines: cleanDoorLines(input.lines) };
    } catch (err: any) {
      const message =
        err?.status === 401 || /no api key|api[_ ]?key|authentication/i.test(err?.message ?? "")
          ? "No key on the deployment — run: npx convex env set --prod ANTHROPIC_API_KEY <key>"
          : err?.message ?? String(err);
      return { ok: false, error: message };
    }
  },
});
