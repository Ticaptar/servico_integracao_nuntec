# servico_integracao_nuntec

Sistema de gastos realizados por departamento, com comparativo anual por conta contabil.

## Stack
- Next.js 15
- React 19
- PostgreSQL

## Setup
1. Copie `apps/web/.env.local.example` para `apps/web/.env.local`.
2. Configure `DATABASE_URL` e `SESSION_SECRET`.
3. Execute o SQL em `apps/web/docs/sql/001_financeiro_schema.sql`.
4. Na raiz do projeto rode `pnpm install`.
5. Inicie com `pnpm dev:web`.

## Funcionalidades
- Login com `public.app_usuario` (mesma tabela do projeto de embarque).
- Permissao por departamento para leitura e escrita.
- Cadastro de contas contabeis por departamento.
- Lancamento mensal de gastos realizados.
- Comparativo anual (ex: 2025 x 2026) por conta e por mes.

## Integracao Nuntec
- A integracao sobe automaticamente no startup do app (`pnpm dev:web` ou `next start`).
- O scheduler roda em loop e nao depende de endpoint HTTP.
- Fluxo de cada execucao:
  - sincroniza `codigo_nuntec` em `frota.equipamento`, `frota.motorista` e tabela de item (`NUNTEC_ITEM_TABLE`)
  - importa abastecimentos de `fuelings.xml` para `frota.abastecimento` (upsert por `codigo_nuntec`)
- Resiliencia:
  - retry automatico em erro (`NUNTEC_SCHEDULER_RETRY_MINUTES`)
  - lock via `pg_try_advisory_lock` para evitar concorrencia entre multiplas instancias
  - timeout por chamada HTTP da Nuntec (`NUNTEC_REQUEST_TIMEOUT_MS`)

## Producao (Docker)
Padrao igual ao RondaFlow (build + `next start` dentro do container).

### 1. Preparar variaveis
1. Copie `.env.production.example` para `.env.production`
2. Preencha:
   - `DATABASE_URL`
   - `SESSION_SECRET`
   - `SESSION_COOKIE_SECURE` (`false` se acesso HTTP direto na porta 3002; `true` se HTTPS)
   - `APP_LOGIN_USER` / `APP_LOGIN_PASS` (opcional)

### 2. Subir container
```bash
docker compose up -d --build
```

### 3. Porta
- Host: `3002`
- Container (Next): `3000`

Se quiser alterar a porta publica, edite `docker-compose.yml`.
