#!/usr/bin/env bash
# Полная остановка test-network + остановка CCaaS-контейнеров чейнкода.
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FABRIC_SAMPLES="${FABRIC_SAMPLES:-$(cd "${PROJECT_ROOT}/../fabric-samples" && pwd)}"
CC_NAME="${CC_NAME:-vintana}"

echo "==> Останавливаю CCaaS-контейнеры чейнкода..."
# Используем awk вместо grep чтобы не падать с set -e когда матчей нет.
mapfile -t CCAAS < <(docker ps -a --format '{{.Names}}' | awk -v cc="${CC_NAME}_ccaas" '$0 ~ cc')
if [[ ${#CCAAS[@]} -gt 0 ]]; then
    docker rm -f "${CCAAS[@]}"
    echo "    удалены: ${CCAAS[*]}"
else
    echo "    CCaaS-контейнеры не найдены (нечего останавливать)"
fi

echo
echo "==> Останавливаю test-network..."
cd "${FABRIC_SAMPLES}/test-network"
./network.sh down

echo
echo "==> Готово. Контейнеры удалены, тома очищены."
echo "    Для нового деплоя: ./scripts/deployChaincode.sh"
