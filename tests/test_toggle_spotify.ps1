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
    $session = $manager.GetCurrentSession()
    if ($session) {
        Write-Host "Active Session:" $session.SourceAppUserModelId
        $toggleOp = $session.TryTogglePlayPauseAsync()
        $res = Await $toggleOp ([System.Boolean])
        Write-Host "TryTogglePlayPauseAsync result:" $res
    }
}
