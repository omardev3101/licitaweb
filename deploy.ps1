# Script de Deploy tvcorp
# Uso: .\deploy.ps1

$plinkPath = "C:\Program Files\PuTTY\plink.exe"
$vpsIP = "187.45.255.59"
$vpsUser = "root"
$vpsPass = "Omar3101@"
$remotePath = "/var/www/licitaweb"

Write-Host "--- Sincronizando com GitHub ---" -ForegroundColor Cyan
https://github.com/omardev3101/licitaweb.git
echo "# licitaweb" >> README.md
git init
git add README.md
git commit -m "first commit"
git branch -M main
git remote add origin https://github.com/omardev3101/licitaweb.git
git push -u origin main
git add .
git commit -m "Update via deploy script"
git push origin master
