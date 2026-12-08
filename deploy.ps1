# Script de Deploy LicitaWeb -> VPS (187.45.255.59)
# Uso: .\deploy.ps1

$ErrorActionPreference = "Stop"

$plinkPath = "C:\Program Files\PuTTY\plink.exe"
$vpsIP = "187.45.255.59"
$vpsUser = "root"
$vpsPass = "Omar3101@"
$remotePath = "/var/www/licitaweb"
$repoUrl = "https://github.com/omardev3101/licitaweb.git"

Write-Host "--- 1. Sincronizando com GitHub (branch main) ---" -ForegroundColor Cyan
git add .
$pending = git status --porcelain
if ($pending) {
    git commit -m "chore: update via deploy.ps1"
}
git push -u origin main

Write-Host "--- 2. Atualizando e compilando na VPS ($vpsIP) ---" -ForegroundColor Cyan
$remoteCmd = @"
set -e
if [ ! -d "$remotePath/.git" ]; then
  git clone "$repoUrl" "$remotePath"
fi
cd "$remotePath"
git fetch origin main
git reset --hard origin/main
npm install
npm run build
pm2 restart licitaweb-api || pm2 start apps/api/dist/server.js --name licitaweb-api --cwd "$remotePath/apps/api"
pm2 save
"@

$tmpScript = [System.IO.Path]::GetTempFileName()
[System.IO.File]::WriteAllText($tmpScript, ($remoteCmd -replace "`r`n", "`n"))
try {
    & $plinkPath -ssh -batch -l $vpsUser -pw $vpsPass $vpsIP -m $tmpScript
} finally {
    Remove-Item $tmpScript -Force -ErrorAction SilentlyContinue
}

Write-Host "--- Deploy concluido com sucesso! ---" -ForegroundColor Green
Write-Host "URL: https://pessistemas.vps-kinghost.net/licitaweb/" -ForegroundColor Green
