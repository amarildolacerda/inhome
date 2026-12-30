part of 'contract_detail_screen.dart';

// 00029 (E027/FR-140): seção "Alterações" no detalhe do contrato — timeline
// newest-first com autor, data, rótulo PT e anterior → novo; filtros de campo
// e autor em AND (FR-142) com paginação por cursor. Extraída em `part` para
// manter a tela principal abaixo de 500 linhas. O backend nega a leitura a
// papéis fora de admin/gestor; aqui a seção simplesmente não aparece.

class _TrailSection extends StatefulWidget {
  const _TrailSection({required this.api, required this.contractId});

  final ApiService api;
  final int contractId;

  @override
  State<_TrailSection> createState() => _TrailSectionState();
}

class _TrailSectionState extends State<_TrailSection> {
  // Catálogo de rótulos PT por coluna (sinal NEW-UI do spec): a UI publica o
  // mesmo texto que o backend grava em field_label.
  static const Map<String, String> _fieldOptions = {
    '': 'Todos os campos',
    'criação': 'Criação',
    'name': 'Nome',
    'object': 'Objeto',
    'purpose_id': 'Finalidade',
    'start_date': 'Início',
    'forecast_date': 'Previsão',
    'perpetual': 'Perpétuo',
    'status': 'Status',
    'prestadores': 'Prestadores',
  };

  final List<Map<String, dynamic>> _entries = [];
  final Map<int, String> _knownAuthors = {};
  String? _field;
  int? _authorId;
  String? _cursor;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load(reset: true);
  }

  Future<void> _load({bool reset = false}) async {
    if (reset) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final result = await widget.api.getContractTrail(
        widget.contractId,
        field: _field,
        author: _authorId,
        cursor: reset ? null : _cursor,
      );
      if (!mounted) return;
      final raw = result['entries'];
      final page = raw is List
          ? raw.whereType<Map<String, dynamic>>().toList()
          : const <Map<String, dynamic>>[];
      final next = result['next_cursor'];
      setState(() {
        if (reset) _entries.clear();
        _entries.addAll(page);
        for (final entry in page) {
          final id = entry['author_id'];
          final name = entry['author_name'];
          if (id is int && name is String) _knownAuthors[id] = name;
        }
        _cursor = next is String && next.isNotEmpty ? next : null;
        _loading = false;
        _error = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  void _setField(String? value) {
    setState(() => _field = value);
    _load(reset: true);
  }

  void _setAuthor(int? value) {
    setState(() => _authorId = value);
    _load(reset: true);
  }

  static String _stamp(String raw) {
    final normalized = raw.contains('T') ? raw : raw.replaceFirst(' ', 'T');
    final date = DateTime.tryParse(normalized);
    if (date == null) return raw;
    String two(int v) => v.toString().padLeft(2, '0');
    return '${two(date.day)}/${two(date.month)}/${date.year} '
        '${two(date.hour)}:${two(date.minute)}';
  }

  Widget _trailTile(Map<String, dynamic> entry) {
    final old = entry['old_value'] ?? '—';
    final next = entry['new_value'] ?? '—';
    final author = entry['author_name'] ?? '—';
    final label = entry['field_label'] ?? entry['field'] ?? '';
    final stamp = _stamp('${entry['created_at']}');
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '$label: $old → $next',
            style: Theme.of(context).textTheme.bodyMedium,
          ),
          Text(
            '$author · $stamp',
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Card(
      child: ExpansionTile(
        key: const ValueKey('trail-section'),
        leading: const Icon(Icons.history),
        title: const Text('Alterações'),
        subtitle: Text(
          _loading ? 'Carregando…' : '${_entries.length} alteração(ões)',
        ),
        initiallyExpanded: false,
        children: [
          ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 260),
            child: SingleChildScrollView(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        DropdownButton<String>(
                          value: _field ?? '',
                          items: [
                            for (final option in _fieldOptions.entries)
                              DropdownMenuItem(
                                value: option.key,
                                child: Text(option.value),
                              ),
                          ],
                          onChanged: (value) =>
                              _setField(value == null || value.isEmpty ? null : value),
                        ),
                        const SizedBox(width: 12),
                        DropdownButton<int>(
                          value: _authorId ?? 0,
                          items: [
                            const DropdownMenuItem(
                              value: 0,
                              child: Text('Todos os autores'),
                            ),
                            for (final author in _knownAuthors.entries)
                              DropdownMenuItem(
                                value: author.key,
                                child: Text(author.value),
                              ),
                          ],
                          onChanged: (value) =>
                              _setAuthor(value == null || value == 0 ? null : value),
                        ),
                      ],
                    ),
                    if (_error != null)
                      Text(
                        _error!,
                        style: TextStyle(color: Theme.of(context).colorScheme.error),
                      ),
                    if (!_loading && _entries.isEmpty && _error == null)
                      const Text('Nenhuma alteração registrada'),
                    for (final entry in _entries) _trailTile(entry),
                    if (_cursor != null)
                      Center(
                        child: TextButton(
                          onPressed: _loading ? null : () => _load(),
                          child: const Text('Carregar mais'),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
