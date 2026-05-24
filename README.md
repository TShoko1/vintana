# Vintana — прототип модели гибридной сертификации

Демонстрационный прототип к ВКР «Модель гибридной сертификации физических артефактов на основе технологии блокчейн» (10.03.01 ИБ, гл. 3.1).

## Что демонстрируется

| Сценарий | Глава ВКР | Эндпойнт API | Вкладка UI |
|---|---|---|---|
| Регистрация артефакта (FR-01) | 2.2.3, 3.1 | `POST /api/artifacts` | «Регистрация» |
| Передача прав (FR-03) | 2.2.3, 3.1 | `POST /api/artifacts/:id/transfer` | «Передача прав» |
| Проверка подлинности (FR-04) | 2.2.3, 3.1 | `POST /api/artifacts/:id/verify` | «Проверка» |
| Просмотр провенанса (FR-05) | 2.2.3 | `GET /api/artifacts/:id/provenance` | «Провенанс» |
| Атака на MSP (гл. 3.2) | 2.4 | переключатель личностей в шапке | любая операция |

## Стек

- **Сеть:** Hyperledger Fabric `test-network` (Org1, Org2, Raft, CouchDB).
- **Chaincode:** Go (`fabric-contract-api-go`), деплой через **Chaincode-as-a-Service (CCaaS)** — `chaincode/`.
- **Backend:** Node.js + Express + `@hyperledger/fabric-gateway` — `backend/`.
- **Frontend:** HTML5 + CSS + Vanilla JS — `backend/public/`.
- **Хеш:** ГОСТ Р 34.11-2012 (Стрибог-256) через `gost-crypto`. Fallback: SHA-256.
- **Электронная подпись:** ECDSA P-256 (стандарт test-network). В промышленной версии — ГОСТ Р 34.10-2012; см. п. 2.3 ВКР.

### Почему CCaaS

В классической модели Hyperledger Fabric пир сам собирает Docker-образ чейнкода и запускает его в дочернем контейнере (требует docker.sock внутри пира). На Windows + Docker Desktop этот сокет проброшен криво (`npipe://...` вместо `unix://...`), отчего фаза `peer chaincode install` падает с `Cannot connect to the Docker daemon`. Также к этой среде нужны образы `fabric-ccenv` и `fabric-baseos`, которые не подкачиваются автоматически.

**Chaincode-as-a-Service** (рекомендованный Hyperledger подход с Fabric 2.4+) разрывает эту зависимость: чейнкод собирается **отдельным Docker-образом** (наш `chaincode/Dockerfile`), запускается **двумя контейнерами** (`peer0org1_vintana_ccaas`, `peer0org2_vintana_ccaas`) на сети `fabric_test`, а пир подключается к ним по gRPC через `connection.json`. Никакого docker-in-docker, никаких windows-багов с сокетом.

В тексте 3.1 ВКР стоит отметить это как осознанный архитектурный выбор: «Чейнкод развёрнут по схеме Chaincode-as-a-Service в соответствии с современной практикой Hyperledger Fabric 2.4+, что обеспечивает изоляцию среды исполнения и упрощает CI/CD».

## Структура проекта

```
vintana/
├── chaincode/                  Go-чейнкод (адаптация asset-transfer-basic)
│   ├── go.mod
│   ├── main.go                 запускает либо ChaincodeServer (CCaaS), либо классический режим
│   ├── Dockerfile              многошаговая сборка → alpine с бинарником
│   ├── .dockerignore
│   ├── vendor/                 вендорированные Go-зависимости (для офлайн-сборки)
│   └── smartcontract/
│       ├── smartcontract.go    Артефакт, провенанс, верификация
│       ├── smartcontract_test.go    13 unit-тестов (PASS)
│       └── mocks/              Counterfeiter-моки + ClientIdentity
├── backend/
│   ├── package.json
│   ├── server.js               Express + REST API
│   ├── lib/
│   │   ├── fabric-client.js    Подключение к шлюзу + кеш
│   │   ├── hash.js             ГОСТ Стрибог + SHA-256
│   │   ├── identities.js       4 личности из test-network
│   │   └── storage.js          Оффчейн-хранилище (JSON-файл)
│   ├── data/                   offchain.json (создаётся автоматически)
│   ├── public/                 Frontend
│   │   ├── index.html
│   │   ├── style.css
│   │   └── app.js
│   └── .env.example
├── scripts/
│   ├── deployChaincode.sh      Поднимает сеть + CCaaS деплой + InitLedger
│   ├── rebuildChaincode.sh     Пересборка образа после правок Go-кода (без передеплоя в Fabric)
│   ├── teardown.sh             Остановка CCaaS-контейнеров + ./network.sh down
│   └── runDemo.ps1             Запуск backend на Windows
└── docs/                       (для скриншотов и UML — гл. 3 ВКР)
```

## Предварительные требования

- Windows 10+ с **WSL2** или **Git Bash** (для `bash`-скриптов сети)
- **Docker Desktop 24+** (запущен)
- **Go 1.23+** (используется для `go mod vendor`)
- **Node.js 20+**
- `fabric-samples` рядом с проектом: `d:\Vintana\fabric-samples`

## Запуск

### 1. Поднять сеть и развернуть chaincode (один раз)

В **Git Bash** (НЕ в PowerShell — `network.sh` это bash-скрипт):

```bash
cd /d/Vintana/vintana
./scripts/deployChaincode.sh
```

Что делает скрипт:
1. `go mod tidy && go mod vendor` для chaincode (вендорим зависимости в репозиторий, чтобы Docker-сборка не требовала интернета).
2. Поднимает `test-network` с CouchDB и каналом `mychannel` (если не запущена).
3. **Собирает Docker-образ** `vintana_ccaas_image:latest` по `chaincode/Dockerfile`.
4. **Пакует чейнкод как CCaaS** (внутри только `connection.json` + `metadata.json`, без кода).
5. Install / Approve / Commit на двух пирах через `peer lifecycle chaincode`.
6. **Запускает 2 контейнера**: `peer0org1_vintana_ccaas` и `peer0org2_vintana_ccaas` на сети `fabric_test`.
7. Вызывает `InitLedger` — на ledger создаются `ART-2026-00001` (Cartier-Bresson) и `ART-2026-00002` (Lange).

Время первого запуска: ~3-4 минуты (тащим образы + первый docker build чейнкода).

### 2. Запустить backend

```powershell
# В PowerShell:
cd d:\Vintana\vintana\backend
copy .env.example .env   # один раз
npm install              # один раз
npm start
```

Или из корня:
```powershell
.\scripts\runDemo.ps1 -HashAlgorithm GOST_R_34.11-2012
```

### 3. Открыть UI

http://localhost:3000

## Запуск тестов чейнкода

```bash
cd /d/Vintana/vintana/chaincode
go test ./... -v
```

Должно быть `13 PASS`. Скриншот успешных тестов — пригодится в разделе апробации.

## Изменили Go-код чейнкода — что дальше

Если изменён только `smartcontract/*.go`, а интерфейс не поменялся, **не нужен полный передеплой**. Достаточно:

```bash
cd /d/Vintana/vintana
./scripts/rebuildChaincode.sh
```

Скрипт пересобирает Docker-образ и перезапускает оба CCaaS-контейнера. Записи в ledger сохраняются. Это занимает ~30 секунд против 3 минут полного деплоя.

Если изменён интерфейс смарт-контракта (новые публичные методы, изменение сигнатур) — нужен передеплой с инкрементом sequence:

```bash
CC_VERSION=2.0 CC_SEQUENCE=2 ./scripts/deployChaincode.sh
```

## API

| Метод | URL | Описание |
|---|---|---|
| `GET` | `/api/health` | Состояние backend, доступность ГОСТ |
| `GET` | `/api/identities` | Список доступных личностей и их MSP |
| `GET` | `/api/artifacts?identity=<key>` | Все артефакты |
| `GET` | `/api/artifacts/:id?identity=<key>` | Один артефакт + связанная оффчейн-запись |
| `GET` | `/api/artifacts/:id/provenance?identity=<key>` | История владения |
| `GET` | `/api/artifacts/:id/qr?identity=<key>` | PNG-QR-код для бумажного COA |
| `POST` | `/api/artifacts` | Регистрация (multipart/form-data c `image`) |
| `POST` | `/api/artifacts/:id/transfer` | Передача прав (JSON) |
| `POST` | `/api/artifacts/:id/verify` | Проверка хеша (multipart) |

Личность можно задать через:
1. Query: `?identity=org1Admin`
2. Header: `X-Identity: org1Admin`
3. Body: `{"identity": "org1Admin", ...}`

Поддерживаемые ключи личностей: `org1Admin`, `org1User`, `org2Admin`, `org2User`.

## Демонстрация атаки на права доступа (гл. 3.2)

1. В UI выберите личность **Org2 — User1 (Коллекционер)**.
2. Откройте «Регистрация», заполните форму, нажмите «Зарегистрировать».
3. Backend получит `403 Forbidden` от чейнкода с сообщением:

   ```
   операция запрещена политикой MSP: требуется "Org1MSP", получен "Org2MSP"
   ```

4. Это иллюстрирует работу MSP + ABAC из п. 2.4 ВКР: даже валидный сертификат не даёт прав за пределами роли.

Для скриншотов также подходит сценарий с передачей: попробуйте передать чужой артефакт с личностью Org2User — чейнкод вернёт `передача запрещена: вызывающая сторона не является текущим владельцем`.

## Compromise / отступление от ВКР

| ВКР (требование) | Прототип | Причина |
|---|---|---|
| ECP-подпись по ГОСТ Р 34.10-2012 | ECDSA P-256 (test-network default) | Тестовая сеть Fabric не настраивается под ГОСТ-сертификаты «из коробки»; в проде потребуется криптопровайдер с ГОСТ. |
| 4 роли (Регистратор/Владелец/Проверяющий/Админ) | Org1MSP=Регистратор, Org2MSP=Владелец/Проверяющий | Test-network имеет 2 MSP. Расширение тривиально через `cryptogen` + новые MSP. |
| УКЭП на аппаратных токенах | Программные ключи в `~/msp/keystore` | Демо. В проде — СКЗИ с поддержкой ГОСТ-2012. |
| ГОСТ Р 34.12-2015 (Кузнечик) для оффчейн-БД | JSON-файл без шифрования | Off-chain слой намеренно упрощён до JSON; хранится только то, что нельзя класть в блокчейн. |

Эти отступления зафиксированы в коде комментариями и подходят для пункта 3.2 («Оценка модели») с оговоркой «в промышленной версии».

## Остановка

```bash
cd /d/Vintana/vintana
./scripts/teardown.sh
```

Удалит контейнеры, тома и сертификаты. Перед повторным запуском — снова `deployChaincode.sh`.

## FAQ

### Можно ли удалить запись об артефакте из реестра?

**По дизайну — нет.** Это намеренное архитектурное решение, отвечающее теме ВКР: блокчейн-реестр обеспечивает **неизменяемость и непрерывность провенанса**. В чейнкоде нет функции `DeleteArtifact`, и это **сильная сторона модели**, а не недостаток:

- Удаление подорвёт ключевое свойство «неизменяемость записей» (раздел 1.3.1 ВКР).
- Оно противоречит требованию FR-07 «Аудит транзакций» (раздел 2.1.2).
- Удаление атрибуции равно фальсификации — именно от этого блокчейн и защищает.

Что делать, если запись действительно нужно «отозвать» (например, после выявления подделки)?

- **Промышленный путь**: добавить транзакцию-маркер «Status: REVOKED» с подписью регистратора и причиной. Сама запись остаётся, но в UI помечается как недействительная. Это сохраняет аудиторский след.
- **Демо-путь** (для чистых скриншотов): полный сброс — `./scripts/teardown.sh && ./scripts/deployChaincode.sh`. Стартует с чистого ledger с двумя демо-записями `ART-2026-00001` и `ART-2026-00002`.

В тексте 3-й главы стоит явно проговорить это ограничение — оно работает в пользу модели.

### Безопасно ли удалить `ВКР.docx` и `ВКР.txt` из `d:\Vintana\`?

**Да, можно удалить когда угодно.** Они лежат **выше** проекта (`d:\Vintana\`, не в `vintana/`), и в коде нет ни одной зависимости от них — это были справочные файлы для разработки. То же касается `extract_docx.py`. После удаления всё продолжит работать.

### Как запустить проект на другом компьютере (с нуля)

Одного `git clone` и `npm start` **не хватит**. Нужен полный набор инструментов и одноразовый деплой Fabric. Чеклист:

**1. Установить инструменты:**

| Инструмент | Зачем | Версия |
|---|---|---|
| **Docker Desktop** | сеть Fabric и контейнеры чейнкода | 24+ |
| **Git for Windows** (включает Git Bash) | запуск bash-скриптов | любая |
| **Node.js** | backend | 20+ |
| **Go** | компиляция чейнкода и `go mod vendor` | 1.23+ |

**2. Скачать `fabric-samples`** — нужны бинарники Fabric (`peer`, `configtxgen` и т. п.) и сама `test-network`:

```bash
mkdir d:\Vintana
cd d:\Vintana
curl -sSL https://raw.githubusercontent.com/hyperledger/fabric/main/scripts/install-fabric.sh -o install-fabric.sh
bash install-fabric.sh -f 2.5.15 binary samples
```

После этого появится папка `d:\Vintana\fabric-samples\` с `bin/`, `config/` и `test-network/`.

**3. Склонировать наш проект:**

```bash
cd d:\Vintana
git clone <URL-репозитория> vintana
```

**4. Установить npm-зависимости (один раз):**

```powershell
cd d:\Vintana\vintana\backend
npm install
```

**5. Развернуть Fabric и chaincode (один раз, в Git Bash):**

```bash
cd /d/Vintana/vintana
./scripts/deployChaincode.sh
```

**6. Запустить backend:**

```powershell
cd d:\Vintana\vintana\backend
npm start
```

**7. Открыть http://localhost:3000**.

В дальнейшем достаточно:
- Запустить Docker Desktop (если он не на автозагрузке).
- Проверить что Fabric-контейнеры живы (`docker ps` должен показывать 7 контейнеров).
- Запустить `npm start`.

Если перезагрузка ПК «рассыпала» сеть — выполнить `./scripts/deployChaincode.sh` заново.

> **Ограничение пути.** Скрипты предполагают, что проект лежит в `d:\Vintana\vintana\`, а `fabric-samples` — в `d:\Vintana\fabric-samples\`. Если папки иначе — задай через переменные окружения: `FABRIC_SAMPLES=/path/to/fabric-samples ./scripts/deployChaincode.sh`.

### А чтобы открыть сайт сразу с любого устройства из интернета?

Это уже отдельная задача публичного деплоя — для прототипа ВКР не нужно. Кратко варианты:

- **LAN (локальная сеть)**: узнай свой IP (`ipconfig` → IPv4) и открой `http://<твой-ip>:3000` с другого устройства в той же Wi-Fi. Сработает, если Windows-фаервол разрешит порт.
- **Тоннель ngrok**: `ngrok http 3000` даёт временную публичную ссылку. Backend по-прежнему крутится на твоём ноуте — выключаешь его, демо умирает.
- **VPS-деплой**: вынести Fabric + backend на VPS (Selectel/Timeweb/AWS). Это 1-2 недели DevOps-работы и для ВКР избыточно.

Для защиты ВКР рекомендуется **запуск на твоём ноуте + скриншоты в текст работы** — стандартная практика демонстрационных прототипов.
