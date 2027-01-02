// Diálogo de conclusão atual da tarefa (texto obrigatório — o backend
// recusa PATCH /tasks/:id/status para Concluída sem ele). Extraído de
// task_list_tile.dart na E029 para o kanban reaproveitar o mesmo
// formulário ao soltar um cartão em "Concluída": cancelar devolve `null`
// e nenhuma chamada à API é feita.

import 'package:flutter/material.dart';

class TaskConclusionDialog extends StatefulWidget {
  const TaskConclusionDialog({super.key});

  /// Abre o diálogo e devolve o texto aparado, ou `null` no cancelar.
  static Future<String?> show(BuildContext context) {
    return showDialog<String>(
      context: context,
      builder: (_) => const TaskConclusionDialog(),
    );
  }

  @override
  State<TaskConclusionDialog> createState() => _TaskConclusionDialogState();
}

class _TaskConclusionDialogState extends State<TaskConclusionDialog> {
  final TextEditingController _controller = TextEditingController();
  bool _empty = true;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Concluir tarefa'),
      content: TextField(
        controller: _controller,
        autofocus: true,
        maxLines: 3,
        onChanged: (value) => setState(() => _empty = value.trim().isEmpty),
        decoration: const InputDecoration(
          labelText: 'Texto de conclusão',
          hintText: 'O que foi feito?',
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(null),
          child: const Text('Cancelar'),
        ),
        FilledButton(
          onPressed: _empty
              ? null
              : () => Navigator.of(context).pop(_controller.text.trim()),
          child: const Text('Concluir'),
        ),
      ],
    );
  }
}
