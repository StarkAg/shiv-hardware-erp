# Keeps the Claude desktop app open on the shop PC.
#
# 1. Every few seconds it switches off "Close" on each Claude window (the window's
#    system-menu Close entry, which Electron also uses for its X button), so the
#    X button, Alt+F4 and the taskbar's "Close window" do nothing.
# 2. If Claude goes away anyway (Quit from its menu or tray, Task Manager, a
#    crash), it opens Claude again.
#
# Started at every sign-in by the shortcut in the Startup folder; see
# docs/keep-claude-open.md.
#
# To close Claude on purpose (an update, a restart), make the pause file first:
#   New-Item "$env:LOCALAPPDATA\keep-claude-open.pause"
# Within 5 seconds Close works again; delete the file afterwards.

$appId    = 'shell:AppsFolder\Claude_pzs8sxrjxfjjc!Claude'
$pause    = Join-Path $env:LOCALAPPDATA 'keep-claude-open.pause'
$log      = Join-Path $env:LOCALAPPDATA 'keep-claude-open.log'
$everySec = 2
$graceSec = 8    # Claude restarts itself after an update; give it a moment first.

# Only one watcher at a time.
$created = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\ShivKeepClaudeOpen', [ref]$created)
if (-not $created) { exit 0 }

Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class ClaudeWin {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetSystemMenu(IntPtr h, bool revert);
  [DllImport("user32.dll")] static extern bool EnableMenuItem(IntPtr m, uint id, uint flags);
  [DllImport("user32.dll")] static extern int GetMenuState(IntPtr m, uint id, uint flags);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  const uint SC_CLOSE = 0xF060, MF_GRAYED = 0x1, MF_DISABLED = 0x2;

  public static List<IntPtr> Windows(uint[] pids) {
    var set = new HashSet<uint>(pids); var found = new List<IntPtr>();
    EnumWindows((h, l) => {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (set.Contains(pid) && IsWindowVisible(h) && GetSystemMenu(h, false) != IntPtr.Zero) found.Add(h);
      return true;
    }, IntPtr.Zero);
    return found;
  }

  // Returns true when it changed something.
  public static bool SetClosable(IntPtr h, bool closable) {
    IntPtr m = GetSystemMenu(h, false);
    if (m == IntPtr.Zero) return false;
    int state = GetMenuState(m, SC_CLOSE, 0);
    if (state == -1) return false;
    bool off = (state & (MF_GRAYED | MF_DISABLED)) != 0;
    if (off == !closable) return false;
    EnableMenuItem(m, SC_CLOSE, closable ? 0u : (MF_GRAYED | MF_DISABLED));
    SetWindowPos(h, IntPtr.Zero, 0, 0, 0, 0, 0x0237); // redraw the frame and its buttons
    return true;
  }
}
'@

function Write-Log($text) {
  $line = '{0:yyyy-MM-dd HH:mm:ss} {1}' -f (Get-Date), $text
  Add-Content -Path $log -Value $line -ErrorAction SilentlyContinue
}

function Get-ClaudeProcs {
  Get-Process -Name Claude -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -like '*\WindowsApps\Claude_*' }
}

Write-Log 'watcher started'
$missingSince = $null

while ($true) {
  $paused = Test-Path $pause
  $procs  = @(Get-ClaudeProcs)

  $wins = @()
  if ($procs.Count -gt 0) {
    $wins = @([ClaudeWin]::Windows([uint32[]]($procs | ForEach-Object { $_.Id })))
    foreach ($w in $wins) {
      if ([ClaudeWin]::SetClosable($w, $paused)) {
        Write-Log ($(if ($paused) { 'paused: Close switched back on' } else { 'Close switched off on a Claude window' }))
      }
    }
  }

  $hasWindow = ($wins.Count -gt 0) -or [bool]($procs | Where-Object { $_.MainWindowHandle -ne 0 })
  if ($paused -or $hasWindow) {
    $missingSince = $null
  } else {
    if (-not $missingSince) { $missingSince = Get-Date }
    if (((Get-Date) - $missingSince).TotalSeconds -ge $graceSec) {
      Write-Log 'Claude was closed; opening it again'
      Start-Process explorer.exe $appId
      $missingSince = $null
      Start-Sleep -Seconds 20   # let it come up before checking again
      continue
    }
  }
  Start-Sleep -Seconds $everySec
}
