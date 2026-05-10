#!/usr/bin/env bash
# Быстрая пересборка чейнкода без передеплоя в Fabric.
# Используется при изменении Go-кода чейнкода — пересобираем Docker-образ
# и перезапускаем CCaaS-контейнеры. Сама запись в ledger остаётся.

set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CC_NAME="${CC_NAME:-vintana}"
CC_PATH="${PROJECT_ROOT}/chaincode"

pushd "${CC_PATH}" > /dev/null
go mod vendor
popd > /dev/null

echo "==> Пересобираю образ ${CC_NAME}_ccaas_image:latest..."
docker build -f "${CC_PATH}/Dockerfile" -t "${CC_NAME}_ccaas_image:latest" --build-arg CC_SERVER_PORT=9999 "${CC_PATH}"

echo "==> Перезапускаю CCaaS-контейнеры..."
PACKAGE_ID=$(docker exec peer0.org1.example.com peer lifecycle chaincode queryinstalled 2>/dev/null | grep -oE 'vintana_[0-9.]+:[a-f0-9]+' | head -1 || echo "")
if [[ -z "${PACKAGE_ID}" ]]; then
    echo "    (!) PACKAGE_ID не найден — выполни сначала ./scripts/deployChaincode.sh"
    exit 1
fi
echo "    PACKAGE_ID=${PACKAGE_ID}"

for org in 1 2; do
    docker rm -f "peer0org${org}_${CC_NAME}_ccaas" 2>/dev/null || true
    docker run --rm -d --name "peer0org${org}_${CC_NAME}_ccaas" \
        --network fabric_test \
        -e CHAINCODE_SERVER_ADDRESS=0.0.0.0:9999 \
        -e CHAINCODE_ID="${PACKAGE_ID}" \
        -e CORE_CHAINCODE_ID_NAME="${PACKAGE_ID}" \
        "${CC_NAME}_ccaas_image:latest"
done

docker ps --format 'table {{.Names}}\t{{.Status}}' | grep "${CC_NAME}_ccaas"
echo "==> Готово."
