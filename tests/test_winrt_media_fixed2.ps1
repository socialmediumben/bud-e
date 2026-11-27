Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]

function Await($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    return $netTask.Result
}

[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media, ContentType = WindowsRuntime] | Out-Null

$op = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()
$manager = Await $op ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])

if ($manager) {
    Write-Host "Manager acquired successfully!"
    $session = $manager.GetCurrentSession()
    if ($session) {
        Write-Host "FOUND ACTIVE SESSION:" $session.SourceAppUserModelId
        $propsOp = $session.TryGetMediaPropertiesAsync()
        $props = Await $propsOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
        Write-Host "Title:" $props.Title
        Write-Host "Artist:" $props.Artist
    } else {
        $sessions = $manager.GetSessions()
        Write-Host "Total sessions in manager:" $sessions.Count
        foreach ($s in $sessions) {
            Write-Host "Session App:" $s.SourceAppUserModelId
        }
    }
} else {
    Write-Host "Manager was null"
}
