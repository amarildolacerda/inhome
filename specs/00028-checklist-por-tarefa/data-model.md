# Data Model: Checklist por tarefa

> E026 · 2026-12-04 · SQLite por domínio; criação aditiva antes de `applySchema`, sem apagar `tasks` nem `purposes`.

| Entity | Attributes (name: type, constraints) | Relationships | State Transitions |
|--------|--------------------------------------|---------------|-------------------|
| `checklist_models` | id: INTEGER PK, purpose_id: INTEGER NOT NULL UNIQUE REFERENCES purposes(id), active: INTEGER NOT NULL DEFAULT 0 CHECK (0,1), activated_at: TEXT NULL, created_by: INTEGER NOT NULL, created_at: TEXT NOT NULL, updated_by: INTEGER, updated_at: TEXT | belongs_to `purposes`; has_many `checklist_items` | inactive → active → inactive (FR-130) |
| `checklist_items` | id: INTEGER PK, model_id: INTEGER NOT NULL REFERENCES checklist_models(id) ON DELETE CASCADE, label: TEXT NOT NULL CHECK (length 1..200), kind: TEXT NOT NULL CHECK ('text','photo'), required: INTEGER NOT NULL CHECK (0,1), position: INTEGER NOT NULL, active: INTEGER NOT NULL DEFAULT 1 CHECK (0,1), created_at: TEXT | belongs_to `checklist_models`; referenced by `checklist_responses` | active → inactive (removal preserves responses, FR-136) |
| `checklist_responses` | id: INTEGER PK, task_id: INTEGER NOT NULL REFERENCES tasks(id), item_id: INTEGER NOT NULL REFERENCES checklist_items(id), text: TEXT NULL CHECK (length <= 4000), photo_path: TEXT NULL, submitted_by: INTEGER NOT NULL, submitted_at: TEXT NOT NULL, UNIQUE(task_id, item_id) | belongs_to `tasks`, `checklist_items` | replaced wholesale on each send (DELETE+INSERT, FR-135) |
| `tasks` (aditivo) | + review_entered_at: TEXT NULL — entrada nominal em Revisão; limpa ao sair | — | set em → Revisão, clear em sair (AD-003) |

**Invariantas**

- 1 modelo por finalidade (`UNIQUE(purpose_id)`); ativo ou não, itens e respostas nunca são apagados por desativação.
- Envio para Revisão grava a rodada inteira na mesma transação do `UPDATE tasks.status` — falha em qualquer item não muda status nem grava nada (FR-131/FR-132).
- Cada item de foto vale uma foto (`photo_path` via `saveToUploads`, limites de E003), sem teto por envio (STF-002).
- `UNIQUE(task_id, item_id)` garante "a última rodada é a válida"; reabertura preserva as linhas (FR-135).
- Modelo editado depois do envio não altera `checklist_responses` já gravadas (FR-136); completude avaliada contra o modelo vigente no envio (STF-004).
