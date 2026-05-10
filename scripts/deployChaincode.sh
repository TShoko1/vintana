#!/usr/bin/env bash
# Деплой чейнкода Vintana в test-network через Chaincode-as-a-Service (CCaaS).
# Запускать из Git Bash на Windows. Скрипт идемпотентен.
#
# CCaaS: чейнкод собирается в отдельный Docker-образ, запускается как два
# контейнера (peer0org1_vintana_ccaas, peer0org2_vintana_ccaas) на порту 9999;
# пиры подключаются к ним через сеть fabric_test без docker-in-docker.

set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FABRIC_SAMPLES="${FABRIC_SAMPLES:-$(cd "${PROJECT_ROOT}/../fabric-samples" && pwd)}"
TEST_NETWORK="${FABRIC_SAMPLES}/test-network"

CC_NAME="${CC_NAME:-vintana}"
CC_VERSION="${CC_VERSION:-1.0}"
CC_SEQUENCE="${CC_SEQUENCE:-1}"
CC_PATH="${PROJECT_ROOT}/chaincode"
CHANNEL_NAME="${CHANNEL_NAME:-mychannel}"

echo "==> [1/5] Подготовка зависимостей Go (go mod tidy && go mod vendor)..."
pushd "${CC_PATH}" > /dev/null
go mod tidy
go mod vendor
popd > /dev/null

echo "==> [2/5] Готовлю PATH с бинарями fabric..."
export PATH="${FABRIC_SAMPLES}/bin:${PATH}"
export FABRIC_CFG_PATH="${FABRIC_SAMPLES}/config"

cd "${TEST_NETWORK}"

if ! docker ps --format '{{.Names}}' | grep -q '^orderer.example.com$'; then
    echo "==> [3/5] Поднимаю test-network с CouchDB и каналом ${CHANNEL_NAME}..."
    ./network.sh up createChannel -c "${CHANNEL_NAME}" -s couchdb
else
    echo "==> [3/5] Сеть уже запущена — пропускаю up."
    if ! docker ps --format '{{.Names}}' | grep -q 'peer0.org1'; then
        echo "    (!) контейнеры пиров не найдены — что-то не так. Проверь docker ps."
        exit 1
    fi
fi

echo "==> [4/5] Деплой ${CC_NAME} v${CC_VERSION} как CCaaS..."
./network.sh deployCCAAS \
    -ccn "${CC_NAME}" \
    -ccp "${CC_PATH}" \
    -ccv "${CC_VERSION}" \
    -ccs "${CC_SEQUENCE}" \
    -c   "${CHANNEL_NAME}"

echo
echo "==> Проверяю что CCaaS-контейнеры поднялись..."
sleep 2
docker ps --format 'table {{.Names}}\t{{.Status}}' | grep -E "ccaas|peer|orderer" || true

echo
echo "==> [5/5] Запускаю InitLedger (загружу 2 демо-артефакта)..."
export CORE_PEER_TLS_ENABLED=true
export CORE_PEER_LOCALMSPID=Org1MSP
export CORE_PEER_TLS_ROOTCERT_FILE="${TEST_NETWORK}/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt"
export CORE_PEER_MSPCONFIGPATH="${TEST_NETWORK}/organizations/peerOrganizations/org1.example.com/users/Admin@org1.example.com/msp"
export CORE_PEER_ADDRESS=localhost:7051

ORDERER_CA="${TEST_NETWORK}/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem"
PEER0_ORG2_CA="${TEST_NETWORK}/organizations/peerOrganizations/org2.example.com/peers/peer0.org2.example.com/tls/ca.crt"

set +e
peer chaincode invoke \
    -o localhost:7050 \
    --ordererTLSHostnameOverride orderer.example.com \
    --tls --cafile "${ORDERER_CA}" \
    -C "${CHANNEL_NAME}" -n "${CC_NAME}" \
    --peerAddresses localhost:7051 --tlsRootCertFiles "${CORE_PEER_TLS_ROOTCERT_FILE}" \
    --peerAddresses localhost:9051 --tlsRootCertFiles "${PEER0_ORG2_CA}" \
    -c '{"function":"InitLedger","Args":[]}' 2>&1
INIT_STATUS=$?
set -e

echo
if [[ ${INIT_STATUS} -eq 0 ]]; then
    echo "==> Готово. Чейнкод ${CC_NAME} развёрнут в канале ${CHANNEL_NAME}."
    echo "    InitLedger выполнен — на ledger лежат ART-2026-00001 и ART-2026-00002."
else
    echo "==> Чейнкод развёрнут, но InitLedger завершился с кодом ${INIT_STATUS}."
    echo "    Это не критично, демо-данные опциональны. Можно продолжать."
fi

echo
echo "    Backend: cd ${PROJECT_ROOT}/backend && npm start"
echo "    UI:      http://localhost:3000"
echo
echo "    Чтобы остановить всё: ./scripts/teardown.sh"
