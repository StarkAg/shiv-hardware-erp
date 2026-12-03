# Where the backups are

- The owner chose on 4 Dec 2026 to stop the two Railway backup services
  (`backups` and `convex-backups`) and delete them.
- The shop PC now copies every Convex project, tables and stored files, to
  `Downloads\Convex Backups` (Windows scheduled task "Convex Backups", 8:30 pm
  daily, or when the PC is next on). Only new files are downloaded. The outcome is
  in `status.json` and `log.txt` there; `PROBLEM.txt` appears when a run fails.
- The old Railway copies are in `Downloads\Convex Backups\railway-old`.
- This PC is the only automatic copy, and it runs only while the PC is on. Keep a
  second copy elsewhere.
- Home's "last good copy" notice was fed by the Railway job (`convex/backups.ts`)
  and is not fed by the PC yet.
- `backup-job/` and `team-backup-job/` stay for their code: `tests/backupContents.test.ts`
  reads one, and the restore command is written there.
