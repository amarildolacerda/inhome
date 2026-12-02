// 00027 E025 (FR-118) — implementação web de PushService (AD-007).
//
// Fala com `window.AppPush` (frontend/web/push_bridge.js) via dart:js_interop.
// Toda promessa devolve string JSON `{"state", "subscription?"}` — o mesmo
// vocabulário do enum PushState.

import 'dart:convert';
import 'dart:js_interop';

import 'push_service.dart';

@JS('AppPush.supported')
external JSBoolean jsPushSupported();

@JS('AppPush.permission')
external JSString jsPushPermission();

@JS('AppPush.active')
external JSPromise<JSString> jsPushActive();

@JS('AppPush.subscribe')
external JSPromise<JSString> jsPushSubscribe(JSString publicKey);

@JS('AppPush.unsubscribe')
external JSPromise<JSString> jsPushUnsubscribe();

PushState _stateOf(Map<String, dynamic> payload) {
  switch (payload['state']) {
    case 'active':
      return PushState.active;
    case 'blocked':
      return PushState.blocked;
    case 'unsupported':
      return PushState.unsupported;
    default:
      return PushState.inactive;
  }
}

Map<String, dynamic> _decode(String raw) {
  final decoded = jsonDecode(raw);
  return decoded is Map ? decoded.cast<String, dynamic>() : <String, dynamic>{};
}

class WebPushService implements PushService {
  @override
  Future<PushState> state() async {
    if (!jsPushSupported().toDart) return PushState.unsupported;
    final active = _stateOf(_decode((await jsPushActive().toDart).toDart));
    if (active == PushState.active) return PushState.active;
    // Sem inscrição no aparelho a permissão é que manda: negada vira
    // "bloqueadas" com orientação, concedida vira "não ativadas".
    switch (jsPushPermission().toDart) {
      case 'denied':
        return PushState.blocked;
      default:
        return PushState.inactive;
    }
  }

  @override
  Future<PushEnableResult> enable(String publicKey) async {
    if (!jsPushSupported().toDart) {
      return const PushEnableResult(PushState.unsupported);
    }
    final payload =
        _decode((await jsPushSubscribe(publicKey.toJS).toDart).toDart);
    final subscription = payload['subscription'];
    return PushEnableResult(
      _stateOf(payload),
      subscription is Map ? subscription.cast<String, dynamic>() : null,
    );
  }

  @override
  Future<PushState> disable() async {
    if (!jsPushSupported().toDart) return PushState.unsupported;
    return _stateOf(_decode((await jsPushUnsubscribe().toDart).toDart));
  }
}

PushService createPushService() => WebPushService();
