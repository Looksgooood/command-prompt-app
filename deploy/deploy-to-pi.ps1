# Run in Windows PowerShell. Deploys prebuilt Santa Buddy to 360kbserver.
# Usage:  .\deploy-to-pi.ps1

$ErrorActionPreference = "Stop"
$zipUrl = "https://raw.githubusercontent.com/Looksgooood/command-prompt-app/cursor/santa-buddy-vite-root-efd7/deploy/santa-ready.zip"
$work = Join-Path $env:TEMP "santa-deploy"
$zip = Join-Path $work "santa-ready.zip"
$out = Join-Path $work "out"
$userHost = "adminpadmin@360kbserver"
$remote = "~/utbildning/santa/"

Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $out | Out-Null

Write-Host "Downloading prebuilt zip..."
Invoke-WebRequest -Uri $zipUrl -OutFile $zip
Expand-Archive $zip -DestinationPath $out -Force

Write-Host "Creating remote folder..."
ssh $userHost "mkdir -p ~/utbildning/santa"

Write-Host "Uploading to $userHost:$remote ..."
scp -r "$out\*" "${userHost}:$remote"

Write-Host "Done. Open http://192.168.68.58/santa/ (after nginx location is set)."
