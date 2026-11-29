/**
 * Shop notices: a few words the owner wants in front of whoever opens the app
 * on the days they cover. Each one pops up when the app is opened on a day from
 * `from` to `to` (both counted, 'YYYY-MM-DD'), and stands as a banner on those
 * days in the Daily view. Add a new one here and deploy the attendance app.
 */
export const NOTICES = [
  {
    from: '2026-11-30',
    to: '2026-12-02',
    text: '30-11-26 को दुकान 1 बजे बंद होगा और 3-12-26 को दुकान पुनः अपने समय से खुलेगा',
  },
]

/** The notice covering this date, if any. */
export const noticeFor = (dateKey) => NOTICES.find((n) => dateKey >= n.from && dateKey <= n.to) || null
