# Vintana – прототип гибридной сертификации физических артефактов

Прототип модели гибридной сертификации уникальных физических артефактов (на примере винтажных фотографий) на основе технологии распределённого реестра Hyperledger Fabric. Объединяет физический артефакт, бумажный сертификат подлинности с QR-кодом и неизменяемую цифровую запись в блокчейне в единую инфраструктуру доверия.

## Основные возможности

- Регистрация артефакта с криптографическим хешированием мастер-файла изображения и метаданных
- Передача прав владения с неизменяемой историей провенанса
- Криптографическая проверка подлинности через сравнение хешей
- Просмотр полной истории передач владения
- Управление доступом на основе MSP-сертификатов участников консорциума
- Автоматическая генерация QR-кода для бумажного сертификата подлинности
- Поддержка двух алгоритмов хеширования: SHA-256 и ГОСТ Р 34.11-2012 («Стрибог»)

## Стек

- **Сеть:** Hyperledger Fabric 2.5 `test-network` (Org1, Org2, Raft-консенсус, CouchDB)
- **Chaincode:** Go (`fabric-contract-api-go`), деплой по схеме **Chaincode-as-a-Service (CCaaS)**
- **Backend:** Node.js 20+ Express + `@hyperledger/fabric-gateway`
- **Frontend:** HTML5 + CSS3 + Vanilla JavaScript (без фронтенд-фреймворков)
- **Хеширование:** ГОСТ Р 34.11-2012 (Стрибог-256) через `gost-crypto`, SHA-256 как резервный алгоритм
- **Подпись транзакций:** ECDSA P-256 (стандарт test-network); в продуктовой версии заменяется на ГОСТ Р 34.10-2012

### Почему CCaaS

В классической модели Hyperledger Fabric пир сам собирает Docker-образ чейнкода и запускает его в дочернем контейнере (требует доступа к `docker.sock` внутри пира). На Windows + Docker Desktop этот сокет проброшен некорректно (`npipe://...` вместо `unix://...`), отчего фаза `peer chaincode install` падает с ошибкой `Cannot connect to the Docker daemon`.

**Chaincode-as-a-Service** (рекомендованный подход с Fabric 2.4+) разрывает эту зависимость: чейнкод собирается отдельным Docker-образом (`chaincode/Dockerfile`), запускается двумя контейнерами (`peer0org1_vintana_ccaas`, `peer0org2_vintana_ccaas`) на сети `fabric_test`, а пир подключается к ним по gRPC через `connection.json`. Никакого docker-in-docker, никаких проблем с сокетом на Windows.

## Структура проекта

```
vintana/
├── chaincode/                  Go-чейнкод
│   ├── go.mod
│   ├── main.go                 запускает либо ChaincodeServer (CCaaS), либо классический режим
│   ├── Dockerfile              многостадийная сборка → alpine с бинарником
│   ├── .dockerignore
│   ├── vendor/                 вендорированные Go-зависимости (для офлайн-сборки)
│   └── smartcontract/
│       ├── smartcontract.go    структуры Artifact, ProvenanceEntry, методы регистрации, передачи, проверки
│       ├── smartcontract_test.go    13 модульных тестов
│       └── mocks/              counterfeiter-моки + ClientIdentity
├── backend/
│   ├── package.json
│   ├── server.js               Express + REST API
│   ├── lib/
│   │   ├── fabric-client.js    подключение к Fabric Gateway, кеш соединений
│   │   ├── hash.js             реализация ГОСТ Р 34.11-2012 и SHA-256
│   │   ├── identities.js       4 идентичности из test-network
│   │   └── storage.js          оффчейн-хранилище (JSON-файл)
│   ├── data/                   offchain.json (создаётся автоматически)
│   ├── public/                 веб-интерфейс
│   │   ├── index.html
│   │   ├── style.css
│   │   └── app.js
│   └── .env.example
├── scripts/
│   ├── deployChaincode.sh      поднимает сеть, развёртывает CCaaS-чейнкод, вызывает InitLedger
│   ├── startAfterReboot.sh     восстанавливает CCaaS-контейнеры после перезагрузки ОС
│   ├── rebuildChaincode.sh     пересборка чейнкод-образа после правок Go-кода
│   ├── teardown.sh             полная остановка инфраструктуры
│   ├── runDemo.ps1             запуск backend из Windows PowerShell
│   ├── benchmark.js            замер латентности операций (медиана и P95)
│   └── validation.js           функциональная проверка прототипа на 20 сценариях
└── README.md
```

## Предварительные требования

- Windows 10+ с **WSL2** или **Git Bash** (для bash-скриптов сети)
- **Docker Desktop 24+** (запущен)
- **Go 1.23+** (для `go mod vendor`)
- **Node.js 20+**
- `fabric-samples` рядом с проектом: `d:\Vintana\fabric-samples`

## Запуск

### 1. Развёртывание сети и чейнкода (один раз)

В **Git Bash** (не в PowerShell – `network.sh` требует bash):

```bash
cd /d/Vintana/vintana
./scripts/deployChaincode.sh
```

Что делает скрипт:

1. `go mod tidy && go mod vendor` для чейнкода (вендоринг зависимостей в репозиторий).
2. Поднимает `test-network` с CouchDB и каналом `mychannel`.
3. Собирает Docker-образ `vintana_ccaas_image:latest` по `chaincode/Dockerfile`.
4. Пакует чейнкод как CCaaS-пакет (внутри только `connection.json` + `metadata.json`).
5. Выполняет Install / Approve / Commit на двух пирах через `peer lifecycle chaincode`.
6. Запускает два контейнера: `peer0org1_vintana_ccaas` и `peer0org2_vintana_ccaas`.
7. Вызывает `InitLedger` – на реестре создаются демо-артефакты `ART-2026-00001` и `ART-2026-00002`.

Время первого запуска: 2–4 минуты.

### 2. Запуск backend

```powershell
cd d:\Vintana\vintana\backend
copy .env.example .env
npm install
npm start
```

Или из корня проекта:

```powershell
.\scripts\runDemo.ps1 -HashAlgorithm GOST_R_34.11-2012
```

### 3. Открыть веб-интерфейс

<http://localhost:3000>

## Запуск тестов чейнкода

```bash
cd /d/Vintana/vintana/chaincode
go test -v -count=1 ./...
```

Должно быть 13 PASS.

## Изменения в Go-коде чейнкода

Если изменён только `smartcontract/*.go` и публичный интерфейс не поменялся, полный передеплой не требуется:

```bash
cd /d/Vintana/vintana
./scripts/rebuildChaincode.sh
```

Скрипт пересобирает Docker-образ и перезапускает оба CCaaS-контейнера. Состояние реестра сохраняется. Занимает ~30 секунд.

Если изменён публичный интерфейс смарт-контракта (новые методы, изменение сигнатур), необходим передеплой с инкрементом sequence:

```bash
CC_VERSION=2.0 CC_SEQUENCE=2 ./scripts/deployChaincode.sh
```

## REST API

| Метод | URL | Описание |
|---|---|---|
| `GET` | `/api/health` | Состояние backend и доступность ГОСТ-реализации |
| `GET` | `/api/identities` | Список доступных идентичностей и их MSP |
| `GET` | `/api/artifacts?identity=<key>` | Все артефакты |
| `GET` | `/api/artifacts/:id?identity=<key>` | Один артефакт + связанная оффчейн-запись |
| `GET` | `/api/artifacts/:id/provenance?identity=<key>` | История владения |
| `GET` | `/api/artifacts/:id/qr?identity=<key>` | PNG QR-кода для бумажного сертификата |
| `POST` | `/api/artifacts` | Регистрация артефакта (multipart/form-data с полем `image`) |
| `POST` | `/api/artifacts/:id/transfer` | Передача прав владения (JSON) |
| `POST` | `/api/artifacts/:id/verify` | Проверка хеша мастер-файла (multipart) |

Идентичность пользователя указывается одним из способов:

1. Query-параметр: `?identity=org1Admin`
2. HTTP-заголовок: `X-Identity: org1Admin`
3. Поле в JSON-теле запроса: `{"identity": "org1Admin", ...}`

Поддерживаемые ключи идентичностей: `org1Admin`, `org1User`, `org2Admin`, `org2User`.

## Дополнительные скрипты

- `scripts/benchmark.js` – замер латентности всех ключевых операций (100 итераций на каждую операцию по каждому алгоритму хеширования). Результат сохраняется в `benchmark-results.csv`.
- `scripts/validation.js` – автоматизированная функциональная проверка прототипа на 20 сценариях (регистрация, передача, верификация, провенанс, MSP). Результаты сохраняются в `validation-results.csv` и `validation-results.md`.

Запуск:

```powershell
node d:\Vintana\vintana\scripts\benchmark.js
node d:\Vintana\vintana\scripts\validation.js
```

## Остановка

```bash
cd /d/Vintana/vintana
./scripts/teardown.sh
```

Удаляет контейнеры, тома и криптографические артефакты. Для повторного запуска – снова `deployChaincode.sh`.

## FAQ

### Почему нет функции удаления артефакта?

Это архитектурное решение, отвечающее природе распределённого реестра: блокчейн обеспечивает **неизменяемость и непрерывность провенанса**. Удаление записи подорвало бы это ключевое свойство и противоречило аудиторскому следу.

Промышленный способ «отозвать» запись (например, при выявлении подделки) – добавить транзакцию-маркер со статусом `REVOKED`, подписью регистратора и причиной. Сама запись остаётся в реестре, но в UI помечается как недействительная.

Для тестовых сценариев: полный сброс через `./scripts/teardown.sh && ./scripts/deployChaincode.sh` – реестр стартует заново с двумя демо-записями.

### Как запустить проект на другом компьютере с нуля?

**1. Установить инструменты:**

| Инструмент | Назначение | Версия |
|---|---|---|
| Docker Desktop | сеть Fabric и контейнеры чейнкода | 24+ |
| Git for Windows (с Git Bash) | запуск bash-скриптов | любая |
| Node.js | backend | 20+ |
| Go | компиляция чейнкода и `go mod vendor` | 1.23+ |

**2. Скачать `fabric-samples`** (бинарники Fabric и эталонная test-network):

```bash
mkdir d:\Vintana
cd d:\Vintana
curl -sSL https://raw.githubusercontent.com/hyperledger/fabric/main/scripts/install-fabric.sh -o install-fabric.sh
bash install-fabric.sh -f 2.5.15 binary samples
```

После этого появится папка `d:\Vintana\fabric-samples\` с `bin/`, `config/` и `test-network/`.

**3. Склонировать репозиторий проекта:**

```bash
cd d:\Vintana
git clone <URL-репозитория> vintana
```

**4. Установить npm-зависимости (один раз):**

```powershell
cd d:\Vintana\vintana\backend
npm install
```

**5. Развернуть Fabric и чейнкод (один раз, в Git Bash):**

```bash
cd /d/Vintana/vintana
./scripts/deployChaincode.sh
```

**6. Запустить backend:**

```powershell
cd d:\Vintana\vintana\backend
npm start
```

**7. Открыть** <http://localhost:3000>.

В дальнейшем достаточно запустить Docker Desktop, проверить наличие семи Fabric-контейнеров (`docker ps`) и стартануть `npm start`. Если перезагрузка ОС «рассыпала» сеть – выполнить `./scripts/startAfterReboot.sh` или `./scripts/deployChaincode.sh`.

> **Ограничение пути:** скрипты предполагают, что проект лежит в `d:\Vintana\vintana\`, а `fabric-samples` – в `d:\Vintana\fabric-samples\`. Если расположение иное – задать через переменную окружения: `FABRIC_SAMPLES=/path/to/fabric-samples ./scripts/deployChaincode.sh`.

### Можно ли открыть веб-интерфейс с другого устройства?

Да, в локальной сети это работает «из коробки»:

- Узнайте IP-адрес хоста (`ipconfig` → IPv4 текущей сети).
- Откройте `http://<IP>:3000` с другого устройства в той же Wi-Fi-сети.

Backend сам определяет LAN-адрес и подставляет его в URL внутри QR-кода – сканирование QR с телефона автоматически открывает страницу проверки артефакта.

Если Windows-фаервол блокирует входящие подключения – разрешить порт 3000 для частной сети.

Для внешнего доступа (из публичного интернета) можно использовать туннель `ngrok http 3000` либо вынести инфраструктуру на VPS.
