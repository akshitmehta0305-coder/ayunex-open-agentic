param(
  [string]$ScreenFile = "",
  [string]$VoiceFile = "",
  [string]$OutFile = ".\AYUNEX-Final-Human-Demo.mp4",
  [double]$MaxSeconds = 118
)

$ErrorActionPreference = "Stop"

# Locate FFmpeg (system PATH or imageio-ffmpeg bundled binary)
$ffmpeg = $null
$cmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
if ($cmd) {
  $ffmpeg = $cmd.Source
} else {
  $pyOut = python -c "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())" 2>$null
  if ($pyOut -and (Test-Path $pyOut.Trim())) { $ffmpeg = $pyOut.Trim() }
}
if (-not $ffmpeg) {
  throw "FFmpeg not found. Install FFmpeg or run: python -m pip install imageio-ffmpeg"
}

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$defaultVisual = Join-Path $scriptDir "AYUNEX-Visual-Guide-NoVoice.mp4"

if ($ScreenFile -and -not $VoiceFile) {
  # Option A: Normalize audio inside your live OBS recording (screen + mic)
  if (-not (Test-Path $ScreenFile)) { throw "ScreenFile not found: $ScreenFile" }
  Write-Host "Normalizing live screen+voice recording to -16 LUFS (trimmed <= ${MaxSeconds}s)..."
  & $ffmpeg -y -hide_banner -loglevel error -i $ScreenFile -t $MaxSeconds `
    -c:v libx264 -preset veryfast -crf 20 -r 60 -pix_fmt yuv420p `
    -af "loudnorm=I=-16:TP=-1.5:LRA=11" -c:a aac -b:a 192k -ar 48000 `
    -movflags +faststart $OutFile
} elseif ($VoiceFile) {
  # Option B: Combine your real human voice file with silent visual track (or custom ScreenFile)
  $vid = if ($ScreenFile) { $ScreenFile } else { $defaultVisual }
  if (-not (Test-Path $vid)) { throw "Visual video not found: $vid" }
  if (-not (Test-Path $VoiceFile)) { throw "VoiceFile not found: $VoiceFile" }
  Write-Host "Merging human voice ($VoiceFile) + visual track ($vid)..."
  & $ffmpeg -y -hide_banner -loglevel error -i $vid -i $VoiceFile -t $MaxSeconds `
    -map 0:v:0 -map 1:a:0 `
    -c:v copy `
    -af "acompressor=threshold=-18dB:ratio=3:attack=10:release=120,loudnorm=I=-16:TP=-1.5:LRA=11" `
    -c:a aac -b:a 192k -ar 48000 -shortest -movflags +faststart $OutFile
} else {
  throw "Provide -ScreenFile (OBS recording with mic) or -VoiceFile (recorded human voice)."
}

$sz = [math]::Round(((Get-Item $OutFile).Length / 1MB), 2)
Write-Host "DONE: $OutFile ($sz MB)"
