// 00031 (E029): kanban por contrato no detalhe do contrato.
//
// Quatro colunas do fluxo atual (Task.flow), filtro por prestador no
// cliente e arrastar com LongPressDraggable + DragTarget (long press
// coexiste com a rolagem da coluna no PWA). Mover chama o PATCH de status
// existente — o servidor continua sendo a autoridade: transição ±1,
// gestor/admin também movem, prestador só as próprias, visitante só lê.
// Soltar em "Concluída" NÃO conclui direto: abre o formulário de
// conclusão atual (TaskConclusionDialog) e cancelar não chama a API.
// Ir para "Revisão" coleta a rodada de checklist como a linha de tarefa
// já faz (E026). Recusa do servidor devolve o cartão com aviso.
// Contrato encerrado (readOnly) não oferece arrastar.
//
// Tempo real: quem escuta o canal existente é a tela do contrato
// (domainEvents → recarrega as tarefas); este quadro só reflete a lista
// nova que recebe, sem canal próprio.

import 'package:flutter/material.dart';

import '../models/task.dart';
import '../services/api_service.dart';
import 'checklist_round_dialog.dart';
import 'task_conclusion_dialog.dart';

class ContractKanban extends StatefulWidget {
  const ContractKanban({
    super.key,
    required this.tasks,
    this.api,
    this.readOnly = false,
    this.linkedProviderIds,
    this.onChanged,
    this.onTapTask,
  });

  /// Tarefas do contrato (já filtradas pela tela chamadora).
  final List<Task> tasks;

  /// Sessão usada na leitura de papel e no PATCH — testes injetam fake.
  final ApiService? api;

  /// Contrato encerrado: quadro somente leitura, sem arrastar.
  final bool readOnly;

  /// Prestadores vinculados ao contrato; prestador fora da lista não
  /// arrasta (desvinculado). Lista vazia/nula não bloqueia aqui — o
  /// servidor recusa de qualquer forma.
  final List<int>? linkedProviderIds;

  /// Chamado após um movimento aceito — a tela recarrega as tarefas.
  final VoidCallback? onChanged;

  /// Toque no cartão (abre o detalhe da tarefa, como na lista).
  final ValueChanged<Task>? onTapTask;

  @override
  State<ContractKanban> createState() => _ContractKanbanState();
}

class _ContractKanbanState extends State<ContractKanban> {
  late final ApiService api = widget.api ?? ApiService();

  late List<Task> _tasks;
  String? _role;
  int? _userId;
  int? _filterAssigneeId;
  bool _moving = false;

  @override
  void initState() {
    super.initState();
    _tasks = List<Task>.of(widget.tasks);
    _resolveActor();
  }

  /// Lista nova da tela (recarga ou evento de tempo real) substitui a
  /// local; rebuild com a mesma lista não desfaz um movimento otimista
  /// ainda não confirmado pela recarga.
  @override
  void didUpdateWidget(covariant ContractKanban oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!_sameTasks(oldWidget.tasks, widget.tasks)) {
      _tasks = List<Task>.of(widget.tasks);
    }
  }

  bool _sameTasks(List<Task> a, List<Task> b) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i].id != b[i].id ||
          a[i].status != b[i].status ||
          a[i].assigneeId != b[i].assigneeId ||
          a[i].title != b[i].title) {
        return false;
      }
    }
    return true;
  }

  /// Papel e id da sessão — quem pode arrastar sai daqui, sem esperar o
  /// 403 do backend (mesmo padrão de TaskListTile).
  Future<void> _resolveActor() async {
    String? role;
    int? userId;
    try {
      role = await api.role;
      final user = await api.currentUser;
      final id = user?['id'];
      if (id is num) userId = id.toInt();
    } catch (_) {
      role = null;
    }
    if (!mounted) return;
    setState(() {
      _role = role;
      _userId = userId;
    });
  }

  /// E029: gestor/admin movem qualquer tarefa; prestador só as próprias;
  /// visitante (e papel ainda não resolvido) só lê. Sair de "Concluída"
  /// não é arrastar — segue pela reabertura justificada atual.
  bool _canMove(Task task) {
    if (widget.readOnly) return false;
    if (task.status == Task.done) return false;
    if (_role == 'admin' || _role == 'gestor') return true;
    if (_role != 'prestador' || _userId == null) return false;
    final linked = widget.linkedProviderIds;
    if (linked != null && linked.isNotEmpty && !linked.contains(_userId)) {
      return false;
    }
    return task.assigneeId == _userId;
  }

  void _snack(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _move(Task task, String target) async {
    if (_moving || task.status == target) return;
    final from = Task.flow.indexOf(task.status);
    final to = Task.flow.indexOf(target);
    // ±1 etapa (decisão E029). Pular etapa nem chama a API; o servidor
    // repetiria a recusa com TASK_INVALID_FLOW.
    if (from < 0 || to < 0 || (to - from).abs() != 1) {
      _snack('Transição inválida: mova uma etapa por vez');
      return;
    }

    final body = <String, dynamic>{'status': target};
    if (target == Task.done) {
      // Concluir arrastando abre o formulário atual; cancelar mantém o
      // status e não chama a API (sem registro parcial).
      final text = await TaskConclusionDialog.show(context);
      if (text == null || text.isEmpty || !mounted) return;
      body['text'] = text;
    }
    if (target == Task.review) {
      final round =
          await collectChecklistRound(context, api: api, taskId: task.id);
      if (round == null || !mounted) return; // usuário cancelou a rodada
      if (round.isNotEmpty) body['checklist'] = round;
    }

    final previous = _tasks;
    setState(() {
      _moving = true;
      _tasks = _tasks
          .map((item) =>
              item.id == task.id ? item.copyWith(status: target) : item)
          .toList();
    });
    try {
      await api.patch('/tasks/${task.id}/status', body: body);
      if (!mounted) return;
      setState(() => _moving = false);
      widget.onChanged?.call();
    } catch (error) {
      if (!mounted) return;
      // Recusado no servidor (fluxo, papel, contrato encerrado): o cartão
      // volta à coluna de origem com aviso.
      setState(() {
        _tasks = previous;
        _moving = false;
      });
      _snack(_errorText(error, 'Transição recusada — cartão devolvido'));
    }
  }

  /// Códigos estáveis do PATCH viram frase PT; sem code, texto cru.
  String _errorText(Object error, String fallback) {
    if (error is ApiException) {
      switch (error.code) {
        case 'TASK_MOVE_FORBIDDEN':
          return 'Você não pode mover esta tarefa';
        case 'TASK_CONCLUSION_TEXT_REQUIRED':
          return 'A conclusão exige o texto da tarefa';
        case 'TASK_INVALID_FLOW':
          return 'Transição inválida: mova uma etapa por vez';
        case 'CHECKLIST_RESPONSES_MISSING':
          return 'Responda todos os itens obrigatórios do checklist';
        case 'CHECKLIST_ROUND_REQUIRED':
          return 'A tarefa exige o checklist respondido antes de concluir';
        case 'CHECKLIST_ITEM_UNKNOWN':
          return 'Item do checklist fora do modelo vigente';
      }
    }
    var text = error.toString().trim();
    if (text.startsWith('Exception(') && text.endsWith(')')) {
      text = text.substring('Exception('.length, text.length - 1);
    } else if (text.startsWith('Exception: ')) {
      text = text.substring('Exception: '.length);
    }
    text = text.trim();
    return text.isEmpty ? fallback : text;
  }

  List<Task> get _visibleTasks {
    final filter = _filterAssigneeId;
    if (filter == null) return _tasks;
    return _tasks.where((task) => task.assigneeId == filter).toList();
  }

  /// Responsáveis presentes nas tarefas do contrato (filtro no cliente).
  Map<int, String> get _assignees {
    final result = <int, String>{};
    for (final task in _tasks) {
      final id = task.assigneeId;
      if (id != null) {
        result[id] = task.assigneeName ?? 'Prestador $id';
      }
    }
    return result;
  }

  String _brDate(String? iso) {
    if (iso == null || iso.isEmpty) return 'Sem prazo';
    final date = iso.split(RegExp(r'[T ]')).first.split('-');
    if (date.length != 3) return iso;
    return '${date[2]}/${date[1]}/${date[0]}';
  }

  String _priorityLabel(String priority) {
    switch (priority) {
      case 'urgent':
        return 'Urgente';
      case 'high':
        return 'Alta';
      case 'medium':
        return 'Média';
      case 'low':
        return 'Baixa';
      default:
        return priority;
    }
  }

  Color _priorityColor(String priority) {
    switch (priority) {
      case 'urgent':
        return Colors.red;
      case 'high':
        return Colors.orange;
      case 'medium':
        return Colors.blue;
      case 'low':
        return Colors.grey;
      default:
        return Colors.grey;
    }
  }

  Widget _card(Task task) {
    final card = Card(
      key: ValueKey('kanban-task-${task.id}'),
      child: InkWell(
        onTap: widget.onTapTask == null ? null : () => widget.onTapTask!(task),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                task.title,
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 4),
              Text(
                'Responsável: ${task.assigneeName ?? 'Sem responsável'}',
                style: Theme.of(context).textTheme.bodySmall,
              ),
              Text(
                'Prazo: ${_brDate(task.dueDate)}',
                style: Theme.of(context).textTheme.bodySmall,
              ),
              const SizedBox(height: 6),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: _priorityColor(task.priority).withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  'Prioridade: ${_priorityLabel(task.priority)}',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: _priorityColor(task.priority),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
    if (!_canMove(task)) return card;
    return LongPressDraggable<Task>(
      data: task,
      feedback: Material(
        elevation: 6,
        child: SizedBox(width: 240, child: card),
      ),
      childWhenDragging: Opacity(opacity: 0.4, child: card),
      child: card,
    );
  }

  Widget _column(String status) {
    final tasks =
        _visibleTasks.where((task) => task.status == status).toList();
    return DragTarget<Task>(
      key: ValueKey('kanban-column-$status'),
      onAcceptWithDetails: (details) => _move(details.data, status),
      builder: (context, candidateData, rejectedData) {
        return Container(
          width: 260,
          margin: const EdgeInsets.only(right: 12),
          decoration: BoxDecoration(
            color: Theme.of(context)
                .colorScheme
                .primary
                .withValues(alpha: candidateData.isNotEmpty ? 0.14 : 0.05),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        status,
                        style: Theme.of(context).textTheme.titleSmall,
                      ),
                    ),
                    Chip(
                      label: Text('${tasks.length}'),
                      visualDensity: VisualDensity.compact,
                    ),
                  ],
                ),
              ),
              Expanded(
                child: tasks.isEmpty
                    ? const Center(child: Text('Sem tarefas'))
                    : ListView(
                        padding: const EdgeInsets.fromLTRB(8, 0, 8, 8),
                        children: [for (final task in tasks) _card(task)],
                      ),
              ),
            ],
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final assignees = _assignees;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            const Text('Filtrar por prestador:'),
            const SizedBox(width: 12),
            DropdownButton<int?>(
              value: _filterAssigneeId,
              items: [
                const DropdownMenuItem<int?>(
                  value: null,
                  child: Text('Todos'),
                ),
                for (final entry in assignees.entries)
                  DropdownMenuItem<int?>(
                    value: entry.key,
                    child: Text(entry.value),
                  ),
              ],
              onChanged: (value) =>
                  setState(() => _filterAssigneeId = value),
            ),
          ],
        ),
        if (widget.readOnly)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text(
              'Contrato encerrado — quadro somente leitura',
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ),
        const SizedBox(height: 8),
        Expanded(
          child: ListView.builder(
            scrollDirection: Axis.horizontal,
            itemCount: Task.flow.length,
            itemBuilder: (context, index) => _column(Task.flow[index]),
          ),
        ),
      ],
    );
  }
}
