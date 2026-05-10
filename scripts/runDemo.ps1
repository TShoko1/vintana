# Удобный запуск backend на Windows.
# Перед использованием: один раз выполнить ./scripts/deployChaincode.sh из Git Bash.

param(
    [int]$Port = 3000,
    [string]$DefaultIdentity = 'org1Admin',
    [string]$HashAlgorithm = 'GOST_R_34.11-2012'
)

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
& "${env:ProgramFiles}\nodejs\npm.cmd" start
