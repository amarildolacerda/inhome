import 'package:flutter/material.dart';

import '../services/push_api.dart';
import '../services/push_service.dart';

/// Tela de notificações (00027 E025, AD-008): estado da ativação no aparelho
/// e lista de aparelhos inscritos com remoção individual. Os dois seams —
/// `service` (permissão/inscrição do navegador) e `api` (rotas /push) — deixam
/// o fluxo testável sem navegador e sem rede.
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key, this.api, this.service});

  /// Seam de teste: fachada das rotas /api/v2/push.
  final PushApi? api;

  /// Seam de teste: implementação de PushService (web ou fake).
  final PushService? service;

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  late final PushApi _api;
  late final PushService _service;

  PushState _state = PushState.inactive;
  List<Map<String, dynamic>> _devices = const [];
  bool _loading = true;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _api = widget.api ?? PushApi();
    _service = widget.service ?? createPushService();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final state = await _service.state();
      final devices = await _api.devices();
      if (!mounted) return;
      setState(() {
        _state = state;
        _devices = devices;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = 'Não foi possível carregar as notificações.';
        _loading = false;
      });
    }
  }

  Future<void> _enable() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final publicKey = await _api.publicKey();
      final result = await _service.enable(publicKey);
      if (result.state == PushState.active && result.subscription != null) {
        await _api.register(result.subscription!);
      }
      final devices = await _api.devices();
      if (!mounted) return;
      setState(() {
        _state = result.state;
        _devices = devices;
        _busy = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = 'Não foi possível ativar as notificações.';
        _busy = false;
      });
    }
  }

  // Cancelar desfaz a inscrição só neste aparelho. As linhas do backend caem
  // sozinhas quando o envio responde 404/410 (FR-121) — os demais aparelhos
  // continuam recebendo.
  Future<void> _disable() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final state = await _service.disable();
      if (!mounted) return;
      setState(() {
        _state = state;
        _busy = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = 'Não foi possível cancelar as notificações.';
        _busy = false;
      });
    }
  }

  Future<void> _remove(Map<String, dynamic> device) async {
    final id = device['id'];
    if (id is! int) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await _api.remove(id);
      if (!mounted) return;
      setState(() {
        _devices = _devices.where((entry) => entry['id'] != id).toList();
        _busy = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = 'Não foi possível remover o aparelho.';
        _busy = false;
      });
    }
  }

  String get _stateLabel {
    switch (_state) {
      case PushState.unsupported:
        return 'Notificações indisponíveis neste navegador.';
      case PushState.inactive:
        return 'Notificações não ativadas.';
      case PushState.active:
        return 'Notificações ativadas.';
      case PushState.blocked:
        return 'Notificações bloqueadas. Libere as notificações nas '
            'configurações do navegador para receber avisos.';
    }
  }

  Widget? get _action {
    switch (_state) {
      case PushState.inactive:
        return ElevatedButton.icon(
          onPressed: _busy ? null : _enable,
          icon: const Icon(Icons.notifications_none),
          label: const Text('Ativar notificações'),
        );
      case PushState.active:
        return OutlinedButton.icon(
          onPressed: _busy ? null : _disable,
          icon: const Icon(Icons.notifications_off_outlined),
          label: const Text('Cancelar notificações'),
        );
      // Bloqueadas: orientação, sem laço de retry (o navegador só libera
      // pelas configurações dele). Indisponível: ação desabilitada.
      case PushState.blocked:
      case PushState.unsupported:
        return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }

    final theme = Theme.of(context);
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Notificações', style: theme.textTheme.titleMedium),
                const SizedBox(height: 8),
                Text(_stateLabel),
                if (_action != null) ...[
                  const SizedBox(height: 12),
                  _action!,
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Aparelhos inscritos', style: theme.textTheme.titleMedium),
                const SizedBox(height: 8),
                if (_devices.isEmpty)
                  const Text('Nenhum aparelho inscrito ainda.')
                else
                  for (final device in _devices) _deviceRow(context, device),
              ],
            ),
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 16),
          Text(_error!, style: theme.textTheme.bodyMedium),
        ],
      ],
    );
  }

  Widget _deviceRow(BuildContext context, Map<String, dynamic> device) {
    return Row(
      children: [
        const Icon(Icons.phone_iphone),
        const SizedBox(width: 12),
        Expanded(
          child: Text(
            device['endpoint'] as String? ?? '',
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
        ),
        IconButton(
          tooltip: 'Remover aparelho',
          icon: const Icon(Icons.delete_outline),
          onPressed: _busy ? null : () => _remove(device),
        ),
      ],
    );
  }
}
