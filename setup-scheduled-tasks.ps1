# setup-scheduled-tasks.ps1
# Creates scheduled tasks for the IT Asset Manager
# Run this script as Administrator

$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$PythonExe  = (Get-Command python -ErrorAction SilentlyContinue).Source
if (-not $PythonExe) {
    $PythonExe = (Get-Command py -ErrorAction SilentlyContinue).Source
}
if (-not $PythonExe) {
    Write-Error "Python not found in PATH. Install Python and ensure it is on your PATH."
    exit 1
}

Write-Host "Project directory : $ProjectDir"
Write-Host "Python executable : $PythonExe"
Write-Host ""

# ─────────────────────────────────────────────────────────────
# Task 1 — Bulk Add All (every hour)
# ─────────────────────────────────────────────────────────────
$BulkTaskName = "IT-AssetManager-BulkAddAll"
$BulkScript   = Join-Path $ProjectDir "_bulk_add_all.py"

$BulkAction  = New-ScheduledTaskAction `
    -Execute $PythonExe `
    -Argument "`"$BulkScript`"" `
    -WorkingDirectory $ProjectDir

$BulkTrigger = New-ScheduledTaskTrigger -RepetitionInterval (New-TimeSpan -Hours 1) -Once -At (Get-Date)

$BulkSettings = New-ScheduledTaskSettingsSet `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 30) `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 5) `
    -StartWhenAvailable

if (Get-ScheduledTask -TaskName $BulkTaskName -ErrorAction SilentlyContinue) {
    Unregister-ScheduledTask -TaskName $BulkTaskName -Confirm:$false
    Write-Host "Replaced existing task: $BulkTaskName"
}

Register-ScheduledTask `
    -TaskName   $BulkTaskName `
    -Action     $BulkAction `
    -Trigger    $BulkTrigger `
    -Settings   $BulkSettings `
    -RunLevel   Highest `
    -Description "Runs _bulk_add_all.py every hour to sync NinjaOne devices into Snipe-IT." | Out-Null

Write-Host "[OK] Scheduled task created: $BulkTaskName (every hour)"

# ─────────────────────────────────────────────────────────────
# Task 2 — Start App (daily at 8:00 AM)
# ─────────────────────────────────────────────────────────────
$StartTaskName = "IT-AssetManager-StartApp"
$StartBat      = Join-Path $ProjectDir "start.bat"

$StartAction  = New-ScheduledTaskAction `
    -Execute "cmd.exe" `
    -Argument "/c `"$StartBat`"" `
    -WorkingDirectory $ProjectDir

$StartTrigger = New-ScheduledTaskTrigger -Daily -At "08:00"

$StartSettings = New-ScheduledTaskSettingsSet `
    -ExecutionTimeLimit (New-TimeSpan -Hours 12) `
    -StartWhenAvailable

if (Get-ScheduledTask -TaskName $StartTaskName -ErrorAction SilentlyContinue) {
    Unregister-ScheduledTask -TaskName $StartTaskName -Confirm:$false
    Write-Host "Replaced existing task: $StartTaskName"
}

Register-ScheduledTask `
    -TaskName   $StartTaskName `
    -Action     $StartAction `
    -Trigger    $StartTrigger `
    -Settings   $StartSettings `
    -RunLevel   Highest `
    -Description "Launches the IT Asset Manager web app (start.bat) daily at 8:00 AM." | Out-Null

Write-Host "[OK] Scheduled task created: $StartTaskName (daily at 08:00 AM)"

# ─────────────────────────────────────────────────────────────
# Summary
# ─────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "Done. Registered tasks:"
Get-ScheduledTask | Where-Object { $_.TaskName -like "IT-AssetManager-*" } |
    Format-Table TaskName, State -AutoSize
