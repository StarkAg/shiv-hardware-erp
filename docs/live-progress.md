# Live progress page

The owner's rule: whenever a job runs longer than about a minute or goes through
many items (posting bills, backups, imports, uploads, deploys), open a live
progress page for it. Always, without being asked, as the job starts.

## What the page shows

- One column per job, all running jobs on one page.
- A big count, "55 of 75", with a bar under it: blue while working, green when
  finished, red when stopped.
- One line saying what is happening now, or why it stopped.
- Every finished item in a list, newest on top.
- The time it last updated; it refreshes itself every 2 seconds.

The look is Signs (`DESIGN.md`). No emojis.

## How

1. The job writes one line per item to a log file: `OK ...` when done, `STOP ...`
   when it halts, and a last line such as `DONE` after its own checks.
2. Write a `jobs.json` outside the repo (the fields are at the top of the script).
3. `node scripts/live-progress.mjs <jobs.json>` in the background.
4. Open `http://127.0.0.1:48752/` in the browser pane and leave it in front.
   If the port is taken, give another as the second argument.

The count comes from the log, never from a guess, and green means the job said it
finished. Stop the page once every job on it is done.

## Keep it on this computer

The page listens on 127.0.0.1 only. It shows party names and amounts, so it is not
hosted, and `jobs.json` and the logs stay out of the repo. Leave ID numbers, bank
account numbers and keys out of the log lines.
