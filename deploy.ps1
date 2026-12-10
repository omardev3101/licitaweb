# Script de Deploy LicitaWeb -> VPS (187.45.255.59)
# Autenticacao via Chave SSH Ed25519 (sem senhas hardcoded no repositorio)
# Uso: .\deploy.ps1

$ErrorActionPreference = "Stop"

$sshPath = "C:\Windows\System32\OpenSSH\ssh.exe"
$sshKey = Join-Path $env:USERPROFILE ".ssh\id_ed25519"
$vpsIP = "187.45.255.59"
$vpsUser = "root"
$remotePath = "/var/www/licitaweb"
$repoUrl = "https://github.com/omardev3101/licitaweb.git"

if (-not (Test-Path $sshKey)) {
    throw "Chave SSH nao encontrada em '$sshKey'. Gere uma chave Ed25519 e autorize na VPS antes do deploy."
}

Write-Host "--- 1. Sincronizando com GitHub (branch main) ---" -ForegroundColor Cyan
git add .
$pending = git status --porcelain
if ($pending) {
    git commit -m "chore: update via deploy.ps1"
}
git push -u origin main

Write-Host "--- 2. Atualizando e compilando na VPS ($vpsIP) ---" -ForegroundColor Cyan
$remoteCmd = @'
set -e
unset NODE_OPTIONS
if [ ! -d "/var/www/licitaweb/.git" ]; then
  git clone "https://github.com/omardev3101/licitaweb.git" "/var/www/licitaweb"
fi
cd "/var/www/licitaweb"
git fetch origin main
git reset --hard origin/main
npm install
npm run build
pm2 restart licitaweb-api --update-env || pm2 start apps/api/dist/server.js --name licitaweb-api --cwd "/var/www/licitaweb/apps/api"
pm2 save
'@

$b64Cmd = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes(($remoteCmd -replace "`r`n", "`n") + "`n"))
& $sshPath -F NUL -i $sshKey -o BatchMode=yes "${vpsUser}@${vpsIP}" "echo $b64Cmd | base64 -d | bash"

if ($LASTEXITCODE -ne 0) {
    throw "Falha no deploy remoto via SSH (exit code $LASTEXITCODE)."
}

Write-Host "--- Deploy concluido com sucesso! ---" -ForegroundColor Green
Write-Host "URL: https://pessistemas.vps-kinghost.net/licitaweb/" -ForegroundColor Green
