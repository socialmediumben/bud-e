[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media, ContentType = WindowsRuntime] | Out-Null

async function TestMedia() {
    $manager = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync().GetAwaiter().GetResult()
    $session = $manager.GetCurrentSession()
    if ($session) {
        Write-Host "Current Media App:" $session.SourceAppUserModelId
        $props = $session.TryGetMediaPropertiesAsync().GetAwaiter().GetResult()
        Write-Host "Track Title:" $props.Title
        Write-Host "Artist:" $props.Artist
    } else {
        Write-Host "No active media session found via SMTC."
    }
}

TestMedia
