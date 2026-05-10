#!/usr/bin/env bash
# Быстрый запуск после перезагрузки ПК.
# Поднимает CCaaS-контейнеры чейнкода, если они отвалились.
# Сама Fabric-сеть (5 контейнеров) должна быть запущена ЗАРАНЕЕ:
# либо через Docker Desktop UI (Play на compose), либо `docker start` вручную.

set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CC_NAME="${CC_NAME:-vintana}"

echo "==> Проверяю, что Fabric-сеть запущена..."
NEED=("orderer.example.com" "peer0.org1.example.com" "peer0.org2.example.com" "couchdb0" "couchdb1")
MISSING=()
for c in "${NEED[@]}"; do
    if ! docker ps --format '{{.Names}}' | grep -qx "$c"; then
        MISSING+=("$c")
    fi
done
if [[ ${#MISSING[@]} -gt 0 ]]; then
    echo
    echo "(!) Не запущены контейнеры: ${MISSING[*]}"
    echo "    Запусти их в Docker Desktop (нажми Play на compose),"
    echo "    либо в терминале: docker start ${MISSING[*]}"
    exit 1
fi
echo "    ОК — все 5 контейнеров живы."

echo
echo "==> Беру PACKAGE_ID установленного чейнкода..."
PACKAGE_ID=$(docker exec peer0.org1.example.com peer lifecycle chaincode queryinstalled 2>/dev/null \
    | grep -oE "${CC_NAME}_[0-9.]+:[a-f0-9]+" | head -1 || echo "")
if [[ -z "${PACKAGE_ID}" ]]; then
    echo "(!) Чейнкод ${CC_NAME} не найден установленным на пир."
    echo "    Видимо, тома пиров были удалены. Полный передеплой:"
    echo "       ./scripts/deployChaincode.sh"
    exit 1
fi
echo "    PACKAGE_ID=${PACKAGE_ID}"

echo
echo "==> Проверяю наличие Docker-образа ${CC_NAME}_ccaas_image:latest..."
if ! docker image inspect "${CC_NAME}_ccaas_image:latest" >/dev/null 2>&1; then
    echo "    Образ не найден — собираю..."
    pushd "${PROJECT_ROOT}/chaincode" > /dev/null
    go mod vendor
    popd > /dev/null
    docker build -f "${PROJECT_ROOT}/chaincode/Dockerfile" \
        -t "${CC_NAME}_ccaas_image:latest" \
        --build-arg CC_SERVER_PORT=9999 \
        "${PROJECT_ROOT}/chaincode"
else
    echo "    ОК — образ есть."
fi

echo
echo "==> Запускаю CCaaS-контейнеры..."
for org in 1 2; do
    NAME="peer0org${org}_${CC_NAME}_ccaas"
    if docker ps --format '{{.Names}}' | grep -qx "${NAME}"; then
        echo "    ${NAME}: уже запущен — пропускаю"
        continue
    fi
    docker rm -f "${NAME}" 2>/dev/null || true
    docker run --rm -d --name "${NAME}" \
        --network fabric_test \
        -e CHAINCODE_SERVER_ADDRESS=0.0.0.0:9999 \
        -e CHAINCODE_ID="${PACKAGE_ID}" \
        -e CORE_CHAINCODE_ID_NAME="${PACKAGE_ID}" \
        "${CC_NAME}_ccaas_image:latest" >/dev/null
    echo "    ${NAME}: запущен"
done

echo
docker ps --format 'table {{.Names}}\t{{.Status}}' | grep -E "${CC_NAME}_ccaas|peer0|orderer|couchdb"
echo
echo "==> Готово. Запускай backend:"
echo "       cd ${PROJECT_ROOT}/backend && npm start"
echo "    UI: http://localhost:3000"
