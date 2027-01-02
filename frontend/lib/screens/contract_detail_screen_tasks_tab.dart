part of 'contract_detail_screen.dart';

/// E029: aba "Atividades" do detalhe do contrato — lista (padrão, como
/// antes) ou kanban por contrato, sobre as mesmas tarefas e callbacks.
class _TasksTab extends StatelessWidget {
  const _TasksTab({
    required this.tasks,
    required this.showKanban,
    required this.onToggleKanban,
    required this.api,
    required this.readOnly,
    required this.linkedProviderIds,
    required this.onChanged,
    required this.onTapTask,
  });

  final List<Task> tasks;
  final bool showKanban;
  final ValueChanged<bool> onToggleKanban;
  final ApiService api;

  /// Contrato encerrado: kanban somente leitura.
  final bool readOnly;
  final List<int> linkedProviderIds;
  final VoidCallback onChanged;
  final ValueChanged<Task> onTapTask;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(24, 12, 24, 0),
          child: SegmentedButton<bool>(
            segments: const [
              ButtonSegment<bool>(
                value: false,
                label: Text('Lista'),
                icon: Icon(Icons.list),
              ),
              ButtonSegment<bool>(
                value: true,
                label: Text('Kanban'),
                icon: Icon(Icons.view_kanban),
              ),
            ],
            selected: {showKanban},
            onSelectionChanged: (selection) =>
                onToggleKanban(selection.first),
          ),
        ),
        Expanded(
          child: showKanban
              ? Padding(
                  padding: const EdgeInsets.fromLTRB(24, 12, 12, 88),
                  child: ContractKanban(
                    tasks: tasks,
                    api: api,
                    readOnly: readOnly,
                    linkedProviderIds: linkedProviderIds,
                    onChanged: onChanged,
                    onTapTask: onTapTask,
                  ),
                )
              : tasks.isEmpty
                  ? Center(
                      child: Text(
                        'Nenhuma tarefa',
                        style: Theme.of(context).textTheme.bodyLarge,
                      ),
                    )
                  : ListView.builder(
                      padding: const EdgeInsets.fromLTRB(24, 16, 24, 88),
                      itemCount: tasks.length,
                      itemBuilder: (context, index) {
                        final task = tasks[index];
                        return TaskListTile(
                          task: task,
                          onChanged: onChanged,
                          onTap: () => onTapTask(task),
                        );
                      },
                    ),
        ),
      ],
    );
  }
}
