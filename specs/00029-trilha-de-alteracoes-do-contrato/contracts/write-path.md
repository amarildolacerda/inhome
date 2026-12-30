# Contrato interno de gravação da trilha — E027

> Não é endpoint público. Nenhuma rota de mutação nova: a trilha é gravada dentro
> das rotas existentes de `backend/src/routes/contracts.js` (FR-137), na mesma
> transação da mutação. Leitura pública em `openapi.yaml`.

## Regras gerais

- **Uma linha por campo efetivamente alterado** no `UPDATE` (diff de colunas),
  com autor (`created_by`/`req.user.id`), timestamp, campo, anterior e novo,
  dentro da própria transação do `update`.
- **No-op não grava**: conjunto vazio de campos alterados → 0 entradas
  (FR-138). `updated_at` tocado sem mudança de valor nunca vira entrada.
- **Status derivado `atrasado`** (calculado na leitura por
  `Contract.effectiveStatus`) nunca gera entrada (FR-138).
- **Diff genérico ignora `prestadores`**: essa coluna/vínculo tem escritor
  único — a rota de vínculo (STF-004/FR-137).
- **Sem backfill**: contratos existentes registram a partir da primeira edição
  posterior à entrega (FR-139).
- **Append-only**, exceto a exclusão em cascata quando o contrato pai é
  apagado — apaga as linhas de trilha do contrato junto (LGPD, STF-005).
- Autoria vem de `req.user` (guardas de E001 garantem admin/gestor nas rotas de
  mutação); nada além de contrato/campo/anterior/novo/autor/timestamp é gravado
  (sem IP, user-agent — minimização LGPD).

## Pontos de emissão por rota

| Rota (prefixo `/api/v2/contracts`) | Entradas emitidas | Campo | old → new |
|---|---|---|---|
| `POST /` | 1 (criação, resumo dos campos preenchidos) | `criacao` | null → resumo |
| `PUT /:id` | 1 por coluna mutável efetivamente alterada | coluna | anterior → novo |
| `POST /:id/extend` | 1 (`forecast_date` mudou) | `forecast_date` | anterior → novo |
| `POST /:id/close` | 1 (transição de status efetiva) | `status` | anterior → novo |
| `POST /:id/providers` | 1 por vínculo | `prestadores` | null (—) → nome do prestador |
| `DELETE /:id/providers/:userId` | 1 por desvínculo | `prestadores` | nome do prestador → null (—) |
| `DELETE /:id` | 0 — apaga as linhas de trilha do contrato em cascata | — | — |

## Cobertura de colunas

Colunas mutáveis de `contracts` hoje (`config/database.js`, `CONTRACTS_DDL`),
base do diff: `name`, `object`, `purpose_id`, `start_date`, `forecast_date`,
`perpetual`, `status`. Lista aberta: coluna mutável nova entra no diff sem
contrato de API novo (clarify 2026-12-05). `id`, `created_by`, `created_at`,
`updated_at` não são rastreáveis.

## Consistência e concorrência

- Escrita na mesma transação do `UPDATE`/`INSERT` — falha posterior não deixa
  lacuna na trilha.
- Sem coluna de versão: última escrita vence; o valor anterior é lido na
  própria transação do `update` (SQLite/sql.js serializa escritas).
- Ordenação de leitura `(created_at DESC, id DESC)` com `id` autoincrement
  monótono — base do cursor keyset `(created_at, id)` (STF-002).

## Erros da leitura (GET /:id/trail)

Referência interna do endpoint público (superfície em `openapi.yaml`; os dois
devem coincidir).

- **Envelope normativo**: `{ error, code? }` — convenção de
  `backend/src/routes/contracts.js`, para todo status de erro. A RFC 9457 de
  research §Checklist API Quality é a referência de design (corpo JSON por
  status, forma única), sem exigir os membros `type`/`title`/`status`: nenhum
  artefato pede o formato estrito da RFC.
- **Código de validação único**: toda falha de validação da query responde
  `400` com `code: 'TRAIL_CURSOR_INVALID'` — o mesmo código do cursor, sem
  código distinto por caso (plan §Error Handling Strategy, linha Validation):

| Caso | Status | code |
|------|--------|------|
| cursor ilegível, fora do contrato ou emitido sob outro filtro/ordenação | 400 | `TRAIL_CURSOR_INVALID` |
| `limit` fora de 1..200 | 400 | `TRAIL_CURSOR_INVALID` |
| `author` não numérico (ex.: `author=abc`) | 400 | `TRAIL_CURSOR_INVALID` |
| parâmetro de query repetido (ex.: `field=status&field=name`) | 400 | `TRAIL_CURSOR_INVALID` |

- **Parâmetro repetido**: rejeitado com `400` — nem o primeiro nem o último
  valor é aceito (fail-fast da query, plan §Error Handling Strategy).
- **`author` não numérico**: rejeitado com `400` antes de qualquer consulta —
  nunca chega à coerção do framework nem vira `500`.

## Testes de aceitação (FR-142)

Linha de stub de `plan.md §Acceptance Test Stubs`, registrada aqui porque
`plan.md` está em 10232/10240 B (orçamento cheio, sem corte disponível):

| Req ID | Test File | Stub Blocks (framework-native) | RED Status |
|--------|-----------|--------------------------------|------------|
| FR-142 | `backend/src/routes/contracts.test.js` | `describe('FR-142 filtros AND e keyset') / it('sem repetição nem omissão')` | failing-assertion |
