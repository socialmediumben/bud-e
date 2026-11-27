param(
    [string]$ProjectDir = (Join-Path $PSScriptRoot "..")
)

$resolved = (Resolve-Path $ProjectDir).Path
$desktop = [Environment]::GetFolderPath('Desktop')
$shortcutPath = Join-Path $desktop "Bud-E Cybernetic Deck.lnk"

$wsh = New-Object -ComObject WScript.Shell
$shortcut = $wsh.CreateShortcut($shortcutPath)
$shortcut.TargetPath = Join-Path $resolved "Launch_BudE_Deck.bat"
$shortcut.WorkingDirectory = $resolved
$shortcut.Description = "Launch Bud-E Cybernetic Workshop Touch Deck & Antigravity Remote"
$shortcut.Save()

Write-Host "[v] Desktop Shortcut successfully created at: $shortcutPath"
