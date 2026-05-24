# Удобный запуск backend на Windows.
# Перед использованием: один раз выполнить ./scripts/deployChaincode.sh из Git Bash.

param(
    [int]$Port = 3000,
    [string]$DefaultIdentity = 'org1Admin',
    [string]$HashAlgorithm = 'GOST_R_34.11-2012'
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$root = Split-Path $PSScriptRoot -Parent
$backend = Join-Path $root 'backend'

Write-Host "==> Параметры:"
Write-Host "    Backend: $backend"
Write-Host "    Порт: $Port"
Write-Host "    Личность по умолчанию: $DefaultIdentity"
Write-Host "    Хеш по умолчанию: $HashAlgorithm"

$env:PORT = $Port
$env:DEFAULT_IDENTITY = $DefaultIdentity
$env:HASH_ALGORITHM = $HashAlgorithm

Set-Location $backend

$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npm) {
    Write-Error "npm не найден в PATH. Установите Node.js или добавьте каталог nodejs в PATH."
    exit 1
}
& $npm.Source start
