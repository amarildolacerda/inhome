# Research: Trilha de alterações do contrato

> E027 · 2026-12-05 · Trilha por campo, UX, casos-limite, LGPD + checklists Security/Data Integrity/API Quality.

## Padrão de trilha por campo
- **Decision**: log por campo na mesma transação da mutação; sem snapshot.
- **Rationale**: repo já usa trilhas append-only; database.js aceita mais um DDL.
- **Rejected**: snapshot por versão não cobre "quem mudou"; trigger não suportado.
- **Pitfalls**: diff fora da transação do UPDATE abre lacuna; no-op não loga.
- **Sources**: https://www.syntaqx.com/docs/building-blocks/audit-trails, https://zeroexp.dev/library/audit-log-table-design

## UX do histórico no detalhe do contrato
- **Decision**: seção "Alterações" no detalhe (E019): ator + campo em PT + antes → depois, mais recente primeiro, paginação.
- **Rationale**: a dúvida nasce no próprio registro; filtro por campo/autor é o padrão.
- **Rejected**: página global — E010/E011 já cobrem; "atualizado em" não diz o que mudou.
- **Pitfalls**: rótulo de tela, não coluna; sem depender só de cor; agrupar rajadas do mesmo autor.
- **Sources**: https://envydesign.jp/patterns/en/detail-activity-log/

## Critérios de aceitação e casos-limite
- **Decision**: só mudança efetiva vira linha; granularidade por campo; leitura paginada; last-write-wins; sem expurgo.
- **Rationale**: updateContract descarta vazio; SQLite serializa escritas sem coluna de versão.
- **Rejected**: version/ETag em contracts — reescreve a API.
- **Pitfalls**: atrasado é derivado, não loga; deleteContract apaga trilha; prestador leva 403.
- **Sources**: https://apbld.com/blog/optimistic-concurrency-stop-silent-overwrites, https://vubon.dev/posts/no-op-update-pattern/

## Minimização LGPD da trilha
- **Decision**: mínimo probatório: contrato, campo, antes, depois, autor, timestamp; sem IP.
- **Rationale**: LGPD art. 6º, III limita ao mínimo; minimizar na origem evita cópia secundária.
- **Rejected**: hash-chain/WORM é enterprise; IP/sessão é outra finalidade (E010/E011).
- **Pitfalls**: antes/depois já contêm dado pessoal do contrato; retenção acompanha o contrato.
- **Sources**: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm

## Checklist Security
- **Decision**: sem papel admin/gestor, 403 de corpo único `{ error: 'Forbidden' }`, idêntico exista o contrato ou não (papel negado nunca vê 404).
- **Rationale**: ASVS V4.1.3 mínimo privilégio; respostas iguais fecham o oracle.
- **Rejected**: 404 uniforme; 403 com ID ou nome no detail.
- **Pitfalls**: status, corpo e latência iguais; sem IP/user-agent; leitura da trilha auditada.
- **Sources**: https://github.com/OWASP/ASVS, https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html

## Checklist Data Integrity
- **Decision**: trilha e mutação na mesma transação; deleteContract remove os dois; DDL com IF NOT EXISTS.
- **Rationale**: transação única elimina dual-write; DDL reexecutável cobre falha parcial.
- **Rejected**: log pós-commit; hash-chain; trigger; migração já editada.
- **Pitfalls**: insert falho reverte a mutação; cascata sem trilha apaga histórico.
- **Sources**: https://dev.to/obsidianstudio/multi-step-flows-stop-at-the-audit-trail-69b, https://llmbestpractices.com/backend/migrations

## Checklist API Quality
- **Decision**: envelope de erro RFC 9457; cursor opaco validado (formato, filtro, ordenação); next_cursor null no fim; filtros em AND; OpenAPI descreve limites.
- **Rationale**: erro consistente evita parse por caso; cursor amarrado ao filtro evita página errada.
- **Rejected**: 200 com success:false; offset; cursor com filtro trocado; sem tie-breaker.
- **Pitfalls**: ordenação não única pula/duplica linhas; cursor malformado → 400, nunca 500; limit na spec.
- **Sources**: https://www.rfc-editor.org/info/rfc9457/, https://www.mehdi.cz/blog/opaque-cursors-bound-to-query

## Summary
Trilha append-only por campo na transação da mutação, timeline filtrável. Checklists: 403 sem payload, DDL idempotente, RFC 9457 com cursor validado. Clarify: prestador e deleteContract.
