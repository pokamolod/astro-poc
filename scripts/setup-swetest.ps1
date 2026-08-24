[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$SwissVersion = "v2.10.3final"
$RepoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..")).Path
$InstallRoot = Join-Path $RepoRoot ".local\swisseph"
$EpheRoot = Join-Path $InstallRoot "ephe"
$ManifestPath = Join-Path $InstallRoot "manifest.json"
$RawBase = "https://raw.githubusercontent.com/aloistr/swisseph/$SwissVersion"

function Get-Sha256Hex {
  param([Parameter(Mandatory = $true)][string]$LiteralPath)

  $Sha256 = [System.Security.Cryptography.SHA256]::Create()
  $Stream = [System.IO.File]::OpenRead($LiteralPath)
  try {
    $Bytes = $Sha256.ComputeHash($Stream)
    return ([System.BitConverter]::ToString($Bytes)).Replace("-", "").ToLowerInvariant()
  }
  finally {
    $Stream.Dispose()
    $Sha256.Dispose()
  }
}

$Artifacts = @(
  [ordered]@{ RelativePath = "swetest64.exe"; Url = "$RawBase/windows/programs/swetest64.exe"; ExpectedSha256 = "c44d29554927ad1ba44196b5b274904f012dacaa3b4797f7f4ae6a48618fc1c5" },
  [ordered]@{ RelativePath = "ephe/sepl_18.se1"; Url = "$RawBase/ephe/sepl_18.se1"; ExpectedSha256 = "20aa1c1d68d98895493aef8a4d67d596823309d55078f6d7a9bdbe0d0c7e8d80" },
  [ordered]@{ RelativePath = "ephe/semo_18.se1"; Url = "$RawBase/ephe/semo_18.se1"; ExpectedSha256 = "1aca59fbd7f73d3882768a847890304261051c5ed965b952b4c9d7c5951833a4" },
  [ordered]@{ RelativePath = "ephe/seas_18.se1"; Url = "$RawBase/ephe/seas_18.se1"; ExpectedSha256 = "df4e9a08186f91e2c91f454ee2d404bf5ecbe61500b2324c28d26e6da2076dc6" }
)

New-Item -ItemType Directory -Force -Path $InstallRoot | Out-Null
New-Item -ItemType Directory -Force -Path $EpheRoot | Out-Null

$Files = foreach ($Artifact in $Artifacts) {
  $Destination = Join-Path $InstallRoot $Artifact.RelativePath
  if (-not (Test-Path -LiteralPath $Destination)) {
    Write-Host "Downloading $($Artifact.RelativePath) from immutable tag $SwissVersion..."
    Invoke-WebRequest -Uri $Artifact.Url -OutFile $Destination -Headers @{ "User-Agent" = "Moonbound-AST-9" }
  }

  $File = Get-Item -LiteralPath $Destination
  if ($File.Length -lt 1024) {
    throw "Downloaded artifact is unexpectedly small: $Destination ($($File.Length) bytes)."
  }

  $ActualSha256 = Get-Sha256Hex -LiteralPath $Destination
  if ($Artifact.ExpectedSha256 -and $ActualSha256 -ne $Artifact.ExpectedSha256) {
    throw "SHA-256 mismatch for $($Artifact.RelativePath): expected $($Artifact.ExpectedSha256), got $ActualSha256."
  }

  [ordered]@{
    path = $Artifact.RelativePath.Replace("\", "/")
    source = $Artifact.Url
    sha256 = $ActualSha256
    bytes = $File.Length
  }
}

$Manifest = [ordered]@{
  component = "Swiss Ephemeris swetest local reference"
  version = $SwissVersion
  license = "AGPL-3.0-or-later OR Swiss Ephemeris Professional License"
  production_use = $false
  files = $Files
}

$Manifest | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $ManifestPath -Encoding utf8
Write-Host "Swiss reference ready: $InstallRoot"
Write-Host "Manifest: $ManifestPath"
