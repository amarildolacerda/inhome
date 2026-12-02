// 00027 E025 (FR-118) — stub de PushService para o VM dos testes (AD-007).
//
// `flutter test` não tem navegador, permissão de notificação nem service
// worker: o stub devolve o estado configurado e registra as chamadas para os
// testes afirmarem o fluxo de ativação/cancelamento.

import 'push_service.dart';

class FakePushService implements PushService {
  FakePushService({PushState state = PushState.inactive}) : _state = state;

  PushState _state;

  /// Perfil do teste: em `enable`, o estado que o navegador devolveria.
  PushState nextState = PushState.active;

  int enableCalls = 0;
  int disableCalls = 0;
  String? lastPublicKey;

  @override
  Future<PushState> state() async => _state;

  @override
  Future<PushEnableResult> enable(String publicKey) async {
    enableCalls += 1;
    lastPublicKey = publicKey;
    if (_state == PushState.unsupported || nextState == PushState.unsupported) {
      _state = PushState.unsupported;
      return const PushEnableResult(PushState.unsupported);
    }
    if (nextState == PushState.blocked) {
      _state = PushState.blocked;
      return const PushEnableResult(PushState.blocked);
    }
    _state = PushState.active;
    return PushEnableResult(_state, {
      'endpoint': 'https://push.invalid/aparelho',
      'keys': {'p256dh': 'stub-p256dh-key', 'auth': 'stub-auth-key'},
    });
  }

  @override
  Future<PushState> disable() async {
    disableCalls += 1;
    if (_state == PushState.active) _state = PushState.inactive;
    return _state;
  }
}

PushService createPushService() => FakePushService();
