param(
    [string]$Action = "info"
)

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

if (-not $manager) {
    @{ status = "error"; error = "No media manager" } | ConvertTo-Json
    exit 0
}

# Find Spotify session or active session
$session = $manager.GetCurrentSession()
if (-not $session) {
    $sessions = $manager.GetSessions()
    foreach ($s in $sessions) {
        if ($s.SourceAppUserModelId -match "Spotify") {
            $session = $s
            break
        }
    }
}

if (-not $session) {
    @{ status = "error"; error = "No active Spotify or media session" } | ConvertTo-Json
    exit 0
}

$result = @{ status = "ok"; app = $session.SourceAppUserModelId; action = $Action }

switch ($Action.ToLower()) {
    "play_pause" {
        $task = $session.TryTogglePlayPauseAsync()
        $ok = Await $task ([System.Boolean])
        $result["success"] = $ok
    }
    "next" {
        $task = $session.TrySkipNextAsync()
        $ok = Await $task ([System.Boolean])
        $result["success"] = $ok
    }
    "prev" {
        $task = $session.TrySkipPreviousAsync()
        $ok = Await $task ([System.Boolean])
        $result["success"] = $ok
    }
    "stop" {
        $task = $session.TryStopAsync()
        $ok = Await $task ([System.Boolean])
        $result["success"] = $ok
    }
    default {
        # Return info
    }
}

# Fetch updated track info
try {
    $propsOp = $session.TryGetMediaPropertiesAsync()
    $props = Await $propsOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    $result["title"] = $props.Title
    $result["artist"] = $props.Artist
    $result["album"] = $props.AlbumTitle
    $result["playback_status"] = $session.GetPlaybackInfo().PlaybackStatus.ToString()
} catch {}

$result | ConvertTo-Json -Compress
