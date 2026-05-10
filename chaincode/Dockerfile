# syntax=docker/dockerfile:1.7
# Многошаговая сборка чейнкода Vintana как сервиса (CCaaS).
# Билдер компилирует Go-бинарник, финальный alpine-образ его запускает на 9999.

FROM golang:1.23-alpine AS builder

ENV CGO_ENABLED=0 \
    GOFLAGS="-mod=vendor"

WORKDIR /src
COPY go.mod go.sum ./
COPY vendor/ ./vendor/
COPY main.go ./
COPY smartcontract/ ./smartcontract/

RUN go build -o /out/vintana .

FROM alpine:3.20
RUN adduser -D -u 1000 vintana
COPY --from=builder /out/vintana /usr/local/bin/vintana

ARG CC_SERVER_PORT=9999
ENV CHAINCODE_SERVER_ADDRESS=0.0.0.0:${CC_SERVER_PORT}
EXPOSE ${CC_SERVER_PORT}

USER vintana
ENTRYPOINT ["/usr/local/bin/vintana"]
