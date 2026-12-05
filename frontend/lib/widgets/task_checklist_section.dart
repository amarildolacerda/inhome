// 00028 E026 (FR-134) — seção de leitura das respostas de checklist no
// detalhe da tarefa. Carrega GET /tasks/:id/checklist e renderiza só quando
// há rodada respondida; sem modelo ou sem respostas a seção não ocupa lugar
// (layout do sheet intacto). Falha de leitura some em silêncio — a seção é
// suplementar e o reload do sheet tenta de novo.

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../services/checklist_api.dart';

class TaskChecklistSection extends StatefulWidget {
  const TaskChecklistSection({super.key, required this.taskId, this.api});

  final int taskId;

  /// Sessão do sheet — os testes injetam a fachada, como nas demais seções.
  final ApiService? api;

  @override
  State<TaskChecklistSection> createState() => _TaskChecklistSectionState();
}

class _TaskChecklistSectionState extends State<TaskChecklistSection> {
  List<Map<String, dynamic>> _responses = const [];
  bool _loaded = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final result = await ChecklistApi(widget.api).taskChecklist(widget.taskId);
      final rows = result['responses'];
      final responses = rows is List
          ? rows
              .whereType<Map>()
              .map((row) => row.cast<String, dynamic>())
              .toList()
          : <Map<String, dynamic>>[];
      if (!mounted) return;
      setState(() {
        _responses = responses;
        _loaded = true;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _loaded = true);
    }
  }

  Widget _buildRow(Map<String, dynamic> row) {
    final label = (row['label'] ?? 'Item do checklist').toString();
    final text = row['text']?.toString();
    final photoPath = row['photo_path']?.toString();
    final isPhoto = row['kind'] == 'photo' || photoPath != null;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(
            isPhoto ? Icons.photo_outlined : Icons.check_circle_outline,
            size: 18,
            color: Theme.of(context).colorScheme.primary,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: const TextStyle(fontWeight: FontWeight.w600)),
                if (text != null && text.isNotEmpty)
                  Text(text, style: const TextStyle(fontSize: 13)),
                if (photoPath != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Image.network(
                      photoPath.startsWith('http')
                          ? photoPath
                          : '/$photoPath',
                      height: 72,
                      errorBuilder: (_, __, ___) => const Row(
                        children: [
                          Icon(Icons.broken_image, size: 16),
                          SizedBox(width: 6),
                          Text('Foto anexada', style: TextStyle(fontSize: 13)),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (!_loaded || _responses.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Divider(height: 32),
        Text('Checklist', style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 4),
        for (final row in _responses) _buildRow(row),
      ],
    );
  }
}
