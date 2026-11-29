# Claude cannot be closed on the shop PC

Owner asked (29 Nov 2026): on this PC, Claude must not be closable. Not "closes
and comes back": the close itself should not work.

`scripts/keep-claude-open.ps1` does it in two layers:

1. **Close switched off.** Every 2 seconds it greys out the Close entry in each
   Claude window's system menu (`EnableMenuItem(SC_CLOSE, MF_GRAYED)`). Claude is
   an Electron app, and Electron reads that same entry to decide whether its X
   button works (`IsClosable`), so the X button, Alt+F4 and the taskbar's
   "Close window" do nothing. Windows has no setting for this; the menu entry is
   the switch. A new Claude window is caught within 2 seconds.
2. **Reopened if it goes anyway.** Quit from Claude's own menu or tray icon, Task
   Manager, or a crash cannot be blocked from outside the app. When Claude has
   had no window for 8 seconds, the watcher opens it again
   (`shell:AppsFolder\Claude_pzs8sxrjxfjjc!Claude`, the Store app's ID, so it
   keeps working after Claude updates itself).

- Started at every Windows sign-in by the shortcut
  `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Keep Claude open.lnk`
  (runs the script hidden with `powershell -WindowStyle Hidden`).
- Only one watcher runs at a time (a named mutex), so starting it twice is harmless.
- Log: `%LOCALAPPDATA%\keep-claude-open.log`.
- Shop PC only. The Mac does not run it.

## Closing Claude on purpose

Make the pause file. Within 2 seconds Close works again and nothing reopens it:

```powershell
New-Item "$env:LOCALAPPDATA\keep-claude-open.pause"
```

Delete it afterwards and Close goes off again:

```powershell
Remove-Item "$env:LOCALAPPDATA\keep-claude-open.pause"
```

## Turning it off for good

Delete the Startup shortcut and stop the watcher. Close stays greyed on the open
window until Claude is restarted (or until a pause, which switches it back on):

```powershell
Remove-Item "$([Environment]::GetFolderPath('Startup'))\Keep Claude open.lnk"
```

```powershell
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*keep-claude-open*' } | ForEach-Object { Stop-Process -Id $_.ProcessId }
```
