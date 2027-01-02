// 00028 E026 (FR-131/FR-132) — coleta da rodada de checklist antes do envio
// para Revisão. O diálogo recebe os itens do modelo vigente e devolve as
// entradas do campo `checklist` do PATCH /tasks/:id/status, ou `null` quando
// o usuário cancela. Foto usa o seletor da plataforma (mesmo caminho de E003)
// e o backend valida de novo antes de gravar.

import 'dart:convert';

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../services/checklist_api.dart';
import '../utils/picked_file.dart';

typedef ChecklistFilePicker = Future<PickedFile?> Function();

/// [FR-131]: com modelo ativo na finalidade, abre a rodada de checklist
/// antes do PATCH para Revisão; sem modelo devolve lista vazia e o fluxo
/// atual segue intacto (FR-133). `null` cancela o envio. Falha na leitura
/// também segue sem checklist — o backend é a garantia: com modelo ativo o
/// PATCH sem rodada responde 400 CHECKLIST_RESPONSES_MISSING.
///
/// Extraído de task_list_tile.dart na E029: a linha de tarefa e o kanban
/// coletam a rodada pelo mesmo caminho.
Future<List<Map<String, dynamic>>?> collectChecklistRound(
  BuildContext context, {
  required ApiService api,
  required int taskId,
}) async {
  try {
    final result = await ChecklistApi(api).taskChecklist(taskId);
    final model = result['checklist'];
    if (model is! Map || model['active'] != true) return const [];
    final rawItems = model['items'];
    final items = rawItems is List
        ? rawItems
            .whereType<Map>()
            .map((entry) => entry.cast<String, dynamic>())
            .toList()
        : <Map<String, dynamic>>[];
    if (items.isEmpty) return const [];
    if (!context.mounted) return null;
    return await ChecklistRoundDialog.open(context, items: items);
  } catch (_) {
    return const [];
  }
}

class ChecklistRoundDialog extends StatefulWidget {
  const ChecklistRoundDialog({super.key, required this.items, this.filePicker});

  /// Itens ativos do modelo (`id`, `label`, `kind`, `required`).
  final List<Map<String, dynamic>> items;

  /// Seletor injetável — produção usa [pickFileForUpload], os testes um stub.
  final ChecklistFilePicker? filePicker;

  /// Abre o diálogo e devolve as entradas da rodada ou `null` (cancela).
  static Future<List<Map<String, dynamic>>?> open(
    BuildContext context, {
    required List<Map<String, dynamic>> items,
    ChecklistFilePicker? filePicker,
  }) {
    return showDialog<List<Map<String, dynamic>>>(
      context: context,
      builder: (_) => ChecklistRoundDialog(items: items, filePicker: filePicker),
    );
  }

  @override
  State<ChecklistRoundDialog> createState() => _ChecklistRoundDialogState();
}

class _ChecklistRoundDialogState extends State<ChecklistRoundDialog> {
  final Map<int, TextEditingController> _controllers = {};
  final Map<int, PickedFile?> _photos = {};
  String? _error;

  static const _maxText = 4000; // plano §Constraints (STF-003)

  int _idOf(Map<String, dynamic> item) => (item['id'] as num).toInt();
  String _labelOf(Map<String, dynamic> item) => (item['label'] ?? '').toString();
  bool _requiredOf(Map<String, dynamic> item) => item['required'] == true;
  bool _isPhoto(Map<String, dynamic> item) => item['kind'] == 'photo';

  @override
  void initState() {
    super.initState();
    for (final item in widget.items) {
      if (!_isPhoto(item)) {
        _controllers[_idOf(item)] = TextEditingController();
      }
    }
  }

  @override
  void dispose() {
    for (final controller in _controllers.values) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _pick(int itemId) async {
    final picked = await (widget.filePicker ?? pickFileForUpload)();
    if (picked == null || !mounted) return;
    setState(() {
      _photos[itemId] = picked;
      _error = null;
    });
  }

  /// Validação local espelhando FR-131: obrigatório sem conteúdo entra na
  /// lista de faltantes; o backend repete a conferência antes de gravar.
  void _submit() {
    final missing = <String>[];
    final entries = <Map<String, dynamic>>[];
    for (final item in widget.items) {
      final id = _idOf(item);
      if (_isPhoto(item)) {
        final photo = _photos[id];
        if (photo == null) {
          if (_requiredOf(item)) missing.add(_labelOf(item));
          continue;
        }
        entries.add({
          'item_id': id,
          'photo': {
            'filename': photo.name,
            'dataBase64': base64Encode(photo.bytes),
          },
        });
      } else {
        final text = _controllers[id]?.text.trim() ?? '';
        if (text.isEmpty) {
          if (_requiredOf(item)) missing.add(_labelOf(item));
          continue;
        }
        entries.add({'item_id': id, 'text': text});
      }
    }
    if (missing.isNotEmpty) {
      setState(() => _error = 'Responda os itens obrigatórios: ${missing.join(', ')}');
      return;
    }
    Navigator.pop(context, entries);
  }

  Widget _buildItem(Map<String, dynamic> item) {
    final id = _idOf(item);
    final isPhoto = _isPhoto(item);
    final photo = _photos[id];
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                isPhoto ? Icons.photo_camera_outlined : Icons.text_fields_outlined,
                size: 18,
                color: Theme.of(context).colorScheme.primary,
              ),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  _labelOf(item),
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
              ),
              if (_requiredOf(item))
                const Text(
                  'Obrigatório',
                  style: TextStyle(fontSize: 12, color: Colors.red),
                ),
            ],
          ),
          const SizedBox(height: 6),
          if (isPhoto)
            Row(
              children: [
                OutlinedButton.icon(
                  onPressed: () => _pick(id),
                  icon: const Icon(Icons.upload_file, size: 18),
                  label: Text(photo == null ? 'Selecionar foto' : 'Trocar foto'),
                ),
                const SizedBox(width: 8),
                if (photo != null) ...[
                  Expanded(
                    child: Text(photo.name, overflow: TextOverflow.ellipsis),
                  ),
                  IconButton(
                    tooltip: 'Remover foto',
                    icon: const Icon(Icons.close, size: 18),
                    onPressed: () => setState(() => _photos[id] = null),
                  ),
                ],
              ],
            )
          else
            TextField(
              controller: _controllers[id],
              maxLength: _maxText,
              decoration: const InputDecoration(
                hintText: 'Resposta',
                isDense: true,
                counterText: '',
                border: OutlineInputBorder(),
              ),
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Checklist de envio'),
      content: SizedBox(
        width: 480,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Responda os itens obrigatórios para enviar à Revisão.',
                style: TextStyle(fontSize: 13),
              ),
              const SizedBox(height: 12),
              if (_error != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Text(
                    _error!,
                    style: const TextStyle(color: Colors.red, fontSize: 13),
                  ),
                ),
              for (final item in widget.items) _buildItem(item),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancelar'),
        ),
        FilledButton(
          onPressed: _submit,
          child: const Text('Enviar para Revisão'),
        ),
      ],
    );
  }
}
