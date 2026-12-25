$ErrorActionPreference = 'Stop'
$runtime = Join-Path (Split-Path -Parent $PSScriptRoot) '.local-sensevoice'
New-Item -ItemType Directory -Force -Path $runtime | Out-Null
function Get-VerifiedSpeechFile($name, $hash) {
  $file = Join-Path $runtime $name
  if ((Test-Path -LiteralPath $file -PathType Leaf) -and (Get-FileHash -LiteralPath $file).Hash -eq $hash) { return }
  $url = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$name"
  & curl.exe --fail --location --retry 3 --connect-timeout 20 --output "$file.part" $url
  if ($LASTEXITCODE -ne 0 -or (Get-FileHash -LiteralPath "$file.part").Hash -ne $hash) {
    throw "Could not verify $name. Run npm run setup-sensevoice again."
  }
  Move-Item -LiteralPath "$file.part" -Destination $file -Force
}
$archive = 'sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17.tar.bz2'
Get-VerifiedSpeechFile 'silero_vad.onnx' '9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6'
Get-VerifiedSpeechFile $archive '7d1efa2138a65b0b488df37f8b89e3d91a60676e416f515b952358d83dfd347e'
& tar.exe -xjf (Join-Path $runtime $archive) -C $runtime --strip-components 1
if ($LASTEXITCODE -ne 0) { throw 'SenseVoice extraction failed.' }
foreach ($file in @('model.int8.onnx', 'tokens.txt')) {
  if (-not (Test-Path -LiteralPath (Join-Path $runtime $file) -PathType Leaf)) { throw "Missing $file" }
}
Write-Host "SenseVoiceSmall and Silero VAD are installed in $runtime."
