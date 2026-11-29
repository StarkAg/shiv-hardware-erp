# Keeps the Claude desktop app open on the shop PC.
# Every few seconds it checks that Claude has a window. If Claude was closed (or
# crashed, or sent to the tray), it opens it again. Started at every sign-in by
# the shortcut in the Startup folder; see docs/keep-claude-open.md.
#
# To close Claude on purpose (an update, a restart), make the pause file first:
#   New-Item "$env:LOCALAPPDATA\keep-claude-open.pause"
# and delete it afterwards. While it exists the watcher leaves Claude alone.

$appId    = 'shell:AppsFolder\Claude_pzs8sxrjxfjjc!Claude'
$pause    = Join-Path $env:LOCALAPPDATA 'keep-claude-open.pause'
$log      = Join-Path $env:LOCALAPPDATA 'keep-claude-open.log'
$everySec = 5
$graceSec = 8    # Claude restarts itself after an update; give it a moment first.

# Only one watcher at a time.
$created = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\ShivKeepClaudeOpen', [ref]$created)
if (-not $created) { exit 0 }

function Write-Log($text) {
  $line = '{0:yyyy-MM-dd HH:mm:ss} {1}' -f (Get-Date), $text
  Add-Content -Path $log -Value $line -ErrorAction SilentlyContinue
}

function Test-ClaudeWindow {
  $procs = Get-Process -Name Claude -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -like '*\WindowsApps\Claude_*' -and $_.MainWindowHandle -ne 0 }
  return [bool]$procs
}

Write-Log 'watcher started'
$missingSince = $null

while ($true) {
  if (Test-Path $pause) {
    $missingSince = $null
  } elseif (Test-ClaudeWindow) {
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
