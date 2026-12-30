// 00028 E026 (FR-128/FR-129/FR-130) — editor do modelo de checklist por
// finalidade. Rótulo, tipo (texto/foto), obrigatoriedade e ordem; Salvar
// substitui o modelo inteiro (PUT) e o interruptor ativa/desativa (PATCH de
// status) sem apagar itens nem respostas. Abrido pela lista de finalidades
// para admin/gestor — o backend repete os guards.

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../services/checklist_api.dart';

const _kinds = <String, String>{'text': 'Texto', 'photo': 'Foto'};
const _maxLabel = 200; // FR-129 / plano §Constraints

class _ItemDraft {
  _ItemDraft({required this.label, required this.kind, required this.isRequired})
      : controller = TextEditingController(text: label);

  String label;
  String kind;
  bool isRequired;
  final TextEditingController controller;

  String get trimmed => controller.text.trim();

  String? get error =>
      trimmed.isEmpty || trimmed.length > _maxLabel
          ? 'Rótulo de 1 a $_maxLabel caracteres'
          : null;

  void dispose() => controller.dispose();
}

class FinalidadeChecklistEditor extends StatefulWidget {
  const FinalidadeChecklistEditor({
    super.key,
    required this.purposeId,
    required this.purposeName,
    this.api,
  });

  final int purposeId;
  final String purposeName;
  final ApiService? api;

  @override
  State<FinalidadeChecklistEditor> createState() =>
      _FinalidadeChecklistEditorState();
}

class _FinalidadeChecklistEditorState extends State<FinalidadeChecklistEditor> {
  late final ApiService _api = widget.api ?? ApiService();
  late final ChecklistApi _checklist = ChecklistApi(_api);

  bool _loading = true;
  bool _busy = false;
  String? _error;
  bool _hasModel = false;
  bool _active = false;
  final List<_ItemDraft> _items = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final draft in _items) {
      draft.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final checklist = await _checklist.purposeChecklist(widget.purposeId);
      final rawItems = checklist?['items'];
      _items
        ..clear()
        ..addAll([
          for (final item in (rawItems is List ? rawItems : const []))
            if (item is Map)
              _ItemDraft(
                label: (item['label'] ?? '').toString(),
                kind: (item['kind'] ?? 'text').toString(),
                isRequired: item['required'] == true,
              ),
        ]);
      if (!mounted) return;
      setState(() {
        _hasModel = checklist != null;
        _active = checklist?['active'] == true;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  Future<void> _save() async {
    if (_busy) return;
    final invalid = _items.where((draft) => draft.error != null).toList();
    if (_items.isEmpty || invalid.isNotEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            _items.isEmpty
                ? 'Adicione ao menos um item ao checklist'
                : invalid.first.error!,
          ),
        ),
      );
      return;
    }
    setState(() => _busy = true);
    try {
      final saved = await _checklist.savePurposeChecklist(
        widget.purposeId,
        items: [
          for (final draft in _items)
            {
              'label': draft.trimmed,
              'kind': draft.kind,
              'required': draft.isRequired,
              'position': _items.indexOf(draft),
            },
        ],
      );
      if (!mounted) return;
      setState(() {
        _hasModel = true;
        _active = saved['active'] == true;
        _busy = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Checklist salvo')),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(_message(e, 'Falha ao salvar o checklist'))),
      );
    }
  }

  Future<void> _toggleActive(bool value) async {
    if (_busy) return;
    if (!_hasModel) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Salve o modelo antes de ativar')),
      );
      return;
    }
    setState(() => _busy = true);
    try {
      await _checklist.setPurposeChecklistActive(widget.purposeId, value);
      if (!mounted) return;
      setState(() {
        _active = value;
        _busy = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(_message(e, 'Falha ao alterar a ativação'))),
      );
    }
  }

  String _message(Object error, String fallback) {
    if (error is ApiException && error.message.isNotEmpty) {
      return error.message;
    }
    final text = error.toString().trim();
    return text.isEmpty ? fallback : text;
  }

  void _addItem() {
    setState(() {
      _items.add(_ItemDraft(label: '', kind: 'text', isRequired: true));
    });
  }

  void _move(int index, int delta) {
    final target = index + delta;
    if (target < 0 || target >= _items.length) return;
    setState(() {
      final item = _items.removeAt(index);
      _items.insert(target, item);
    });
  }

  void _remove(int index) {
    setState(() {
      _items.removeAt(index).dispose();
    });
  }

  Widget _buildItem(_ItemDraft draft, int index) {
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  TextField(
                    controller: draft.controller,
                    maxLength: _maxLabel,
                    decoration: const InputDecoration(
                      labelText: 'Rótulo do item',
                      isDense: true,
                      counterText: '',
                      border: OutlineInputBorder(),
                    ),
                    onChanged: (_) => setState(() {}),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      DropdownButton<String>(
                        value: draft.kind,
                        isDense: true,
                        items: [
                          for (final entry in _kinds.entries)
                            DropdownMenuItem(
                              value: entry.key,
                              child: Text(entry.value),
                            ),
                        ],
                        onChanged: (value) {
                          if (value == null) return;
                          setState(() => draft.kind = value);
                        },
                      ),
                      const SizedBox(width: 12),
                      FilterChip(
                        label: const Text('Obrigatório'),
                        selected: draft.isRequired,
                        onSelected: (value) =>
                            setState(() => draft.isRequired = value),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            Column(
              children: [
                IconButton(
                  tooltip: 'Subir',
                  icon: const Icon(Icons.arrow_upward, size: 18),
                  onPressed: index == 0 ? null : () => _move(index, -1),
                ),
                IconButton(
                  tooltip: 'Descer',
                  icon: const Icon(Icons.arrow_downward, size: 18),
                  onPressed: index == _items.length - 1
                      ? null
                      : () => _move(index, 1),
                ),
                IconButton(
                  tooltip: 'Remover item',
                  icon: const Icon(Icons.delete_outline, size: 18),
                  onPressed: () => _remove(index),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('Checklist — ${widget.purposeName}'),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.error_outline,
                          size: 48, color: Colors.red),
                      const SizedBox(height: 12),
                      Text(_error!),
                      const SizedBox(height: 12),
                      OutlinedButton.icon(
                        onPressed: _load,
                        icon: const Icon(Icons.refresh),
                        label: const Text('Tentar novamente'),
                      ),
                    ],
                  ),
                )
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    Text(
                      'Itens exigidos no envio para Revisão desta finalidade.',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                    const SizedBox(height: 12),
                    if (_items.isEmpty)
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 24),
                        child: Center(
                          child: Text('Nenhum item — adicione o primeiro'),
                        ),
                      ),
                    for (var i = 0; i < _items.length; i++)
                      _buildItem(_items[i], i),
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      onPressed: _addItem,
                      icon: const Icon(Icons.add),
                      label: const Text('Adicionar item'),
                    ),
                  ],
                ),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          child: Row(
            children: [
              Switch(
                value: _active,
                onChanged: _busy ? null : _toggleActive,
              ),
              const SizedBox(width: 4),
              const Text('Modelo ativo'),
              const Spacer(),
              FilledButton(
                onPressed: _busy ? null : _save,
                child: const Text('Salvar'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
