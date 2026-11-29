# Claude stays open on the shop PC

Owner asked (29 Nov 2026): on this PC, Claude must not be closable.

Windows has no way to disable the Claude app's close button, so a small watcher
reopens it instead. `scripts/keep-claude-open.ps1` checks every 5 seconds that the
Claude desktop app has a window. When it has had none for 8 seconds (closed,
crashed, or sent to the tray) it opens Claude again, so a close lasts about
10-15 seconds.

- Started at every Windows sign-in by the shortcut
  `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Keep Claude open.lnk`
  (runs the script hidden with `powershell -WindowStyle Hidden`).
- Only one watcher runs at a time (a named mutex), so starting it twice is harmless.
- Log: `%LOCALAPPDATA%\keep-claude-open.log`, one line per reopen.
- It opens Claude as `shell:AppsFolder\Claude_pzs8sxrjxfjjc!Claude` (the Store
  app's ID), so it keeps working after Claude updates itself.
- Shop PC only. The Mac does not run it.

## Closing Claude on purpose

Make the pause file, close Claude, and delete the file when done:

```powershell
New-Item "$env:LOCALAPPDATA\keep-claude-open.pause"
```

```powershell
Remove-Item "$env:LOCALAPPDATA\keep-claude-open.pause"
```

## Turning it off for good

Delete the Startup shortcut and stop the watcher:

```powershell
Remove-Item "$([Environment]::GetFolderPath('Startup'))\Keep Claude open.lnk"
```

```powershell
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*keep-claude-open*' } | ForEach-Object { Stop-Process -Id $_.ProcessId }
```
