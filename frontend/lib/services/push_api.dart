// 00027 E025 (FR-119/FR-126) — cliente das rotas /api/v2/push.
//
// Uma instância por chamada, como as demais fachadas do app: nada de estado
// compartilhado entre telas. Os testes injetam uma subclasse nos métodos.

import 'api_service.dart';

class PushApi {
  PushApi([ApiService? api]) : _api = api ?? ApiService();

  final ApiService _api;

  /// Chave pública VAPID usada pelo navegador para criar a inscrição.
  Future<String> publicKey() async {
    final result = await _api.get('/push/public-key');
    return result['publicKey'] as String;
  }

  /// Aparelhos inscritos do usuário da sessão.
  Future<List<Map<String, dynamic>>> devices() async {
    final result = await _api.get('/push/subscriptions');
    final list = result['subscriptions'];
    if (list is! List) return const [];
    return list
        .whereType<Map>()
        .map((entry) => entry.cast<String, dynamic>())
        .toList();
  }

  /// Registra a inscrição criada neste aparelho.
  Future<void> register(Map<String, dynamic> subscription) async {
    await _api.post('/push/subscriptions', body: subscription);
  }

  /// Remove um aparelho; os demais continuam inscritos.
  Future<void> remove(int id) async {
    await _api.delete('/push/subscriptions/$id');
  }
}
