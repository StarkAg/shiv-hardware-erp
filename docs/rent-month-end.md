# Rent goes on the books at the month's end

Owner, 16 Dec 2026: "post rent after like month end". December's rent had gone
on as JRN-0014, dated 01/12/26, two weeks before the month was over.

How it works now (`convex/monthly.ts`):

- A month's rent Journal (Dr Rent, Cr the premises' account) is dated the
  month's **last day**, e.g. Dec 2026 is dated 31/12/26. Months charged before
  this change (Jul to Nov 2026) keep their dates on the 1st.
- It is posted by the nightly job `rentMonthEnd` (convex/crons.ts, 11:30 pm in
  the shop), which does something only on the month's last day.
- A month cannot be charged before its last day: the rent screen's Charge
  button is off and reads "Dec 2026 posts on 31 Dec", and `monthly:chargeRent`
  refuses. After the last day, both work as before for a month the job missed.
- A month that went on early comes off with `monthly:removeRent` (to the
  Trash, where it can be put back; written in the history). Look first:

      npx convex run --prod monthly:removeRent '{"month":"2026-12","dryRun":true}'
      npx convex run --prod monthly:removeRent '{"month":"2026-12","dryRun":false}'

  `only` limits it to the premises named. The month-end job posts the month
  again on its last day.

The rent payment reminder (`rentReminder`) is unchanged: it still shows from
the 1st, since rent is paid during the month, before it is posted.
