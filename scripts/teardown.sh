#!/usr/bin/env bash
# Полная остановка test-network + остановка CCaaS-контейнеров чейнкода.
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FABRIC_SAMPLES="${FABRIC_SAMPLES:-$(cd "${PROJECT_ROOT}/../fabric-samples" && pwd)}"
CC_NAME="${CC_NAME:-vintana}"

echo "==> Останавливаю CCaaS-контейнеры чейнкода..."
docker ps -a --format '{{.Names}}' | grep -E "${CC_NAME}_ccaas" | xargs -r docker rm -f

echo "==> Останавливаю test-network..."
cd "${FABRIC_SAMPLES}/test-network"
./network.sh down

echo "==> Готово. Контейнеры удалены, тома очищены."
