// 00027 E025 (FR-118) — superfície de notificação do app.
//
// O estado é do navegador (permissão + inscrição no service worker); o
// backend só guarda a inscrição recebida. `flutter test` roda no VM sem
// navegador, então o import condicional troca a implementação web pelo stub
// (AD-007) — a interface é a mesma nos dois casos.

import 'push_service_stub.dart'
    if (dart.library.js_interop) 'push_service_web.dart' as backend;

/// Estados visíveis de notificação (FR-118).
enum PushState {
  /// Navegador sem Web Push: ação indisponível, resto do app segue.
  unsupported,

  /// Permissão ainda não concedida (ou concedida sem inscrição ativa).
  inactive,

  /// Permissão concedida e inscrição ativa neste aparelho.
  active,

  /// Permissão negada: orientação para liberar nas configurações do
  /// navegador, sem laço de retry.
  blocked,
}

/// Resultado de `PushService.enable`: o estado final e, quando ativo, a
/// inscrição a registrar em `POST /api/v2/push/subscriptions`.
class PushEnableResult {
  const PushEnableResult(this.state, [this.subscription]);

  final PushState state;
  final Map<String, dynamic>? subscription;
}

/// Contrato consumido pela tela de notificações e injetável nos testes.
abstract class PushService {
  /// Estado corrente do aparelho.
  Future<PushState> state();

  /// Pede permissão e cria a inscrição no casco registrado.
  Future<PushEnableResult> enable(String publicKey);

  /// Cancela a inscrição deste aparelho (os demais não são afetados).
  Future<PushState> disable();
}

/// Backend da plataforma: web (dart:js_interop) ou stub (VM de teste).
PushService createPushService() => backend.createPushService();
