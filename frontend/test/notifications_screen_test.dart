// 00027 E025 (FR-118/FR-126) — tela de notificações.
//
// Fakes nos seams `service` (PushService) e `api` (ApiService): nenhum teste
// toca navegador, permissão de notificação ou HTTP. Roda no SDK do Docker
// (ghcr.io/cirruslabs/flutter:stable).

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:project_manager/screens/notifications_screen.dart';
import 'package:project_manager/services/push_api.dart';
import 'package:project_manager/services/push_service.dart';

class _FakePushService implements PushService {
  _FakePushService({this.current = PushState.inactive});

  PushState current;
  int enableCalls = 0;
  int disableCalls = 0;
  String? lastPublicKey;

  @override
  Future<PushState> state() async => current;

  @override
  Future<PushEnableResult> enable(String publicKey) async {
    enableCalls += 1;
    lastPublicKey = publicKey;
    current = PushState.active;
    return const PushEnableResult(PushState.active, {
      'endpoint': 'https://push.e25.test/aparelho',
      'keys': {'p256dh': 'BQ-fake', 'auth': 'BQ-fake'},
    });
  }

  @override
  Future<PushState> disable() async {
    disableCalls += 1;
    current = PushState.inactive;
    return current;
  }
}

class _FakeApi extends PushApi {
  _FakeApi({this.subscriptions = const []});

  final List<Map<String, dynamic>> subscriptions;
  final List<String> deleted = [];
  Map<String, dynamic>? registered;

  @override
  Future<String> publicKey() async => 'public-key-fake';

  @override
  Future<List<Map<String, dynamic>>> devices() async => subscriptions;

  @override
  Future<void> register(Map<String, dynamic> subscription) async {
    registered = subscription;
  }

  @override
  Future<void> remove(int id) async {
    deleted.add('/push/subscriptions/$id');
  }
}

Map<String, dynamic> device(int id, String suffix) => {
      'id': id,
      'endpoint': 'https://push.e25.test/$suffix',
      'created_at': '2026-11-26 10:00:00',
      'last_seen_at': '2026-11-26 12:00:00',
    };

Future<void> _pumpScreen(
  WidgetTester tester, {
  required _FakeApi api,
  required _FakePushService service,
}) async {
  // UniqueKey: cada pump cria um State novo, como acontece ao navegar para a
  // tela — sem ela o Flutter reaproveita o State e o estado não é relido.
  await tester.pumpWidget(MaterialApp(
    home: NotificationsScreen(key: UniqueKey(), api: api, service: service),
  ));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('FR-118 states', (tester) async {
    await tester.binding.setSurfaceSize(const Size(900, 1400));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    // Indisponível: navegador sem suporte a push.
    await _pumpScreen(tester,
        api: _FakeApi(),
        service: _FakePushService(current: PushState.unsupported));
    expect(find.textContaining('indisponíveis'), findsOneWidget);
    expect(find.text('Ativar notificações'), findsNothing);

    // Bloqueado: orientação visível e sem laço de retry.
    await _pumpScreen(tester,
        api: _FakeApi(),
        service: _FakePushService(current: PushState.blocked));
    expect(find.textContaining('bloqueadas'), findsOneWidget);
    expect(find.textContaining('configurações do navegador'), findsOneWidget);
    expect(find.text('Ativar notificações'), findsNothing);

    // Inativo: ação de ativação presente e funcional.
    final inactive = _FakePushService(current: PushState.inactive);
    await _pumpScreen(tester, api: _FakeApi(), service: inactive);
    expect(find.textContaining('não ativadas'), findsOneWidget);
    await tester.tap(find.text('Ativar notificações'));
    await tester.pumpAndSettle();
    expect(inactive.enableCalls, 1);
    expect(inactive.lastPublicKey, 'public-key-fake');
    expect(find.text('Notificações ativadas.'), findsOneWidget);

    // Ativo: cancelamento visível.
    final active = _FakePushService(current: PushState.active);
    await _pumpScreen(tester, api: _FakeApi(), service: active);
    expect(find.text('Notificações ativadas.'), findsOneWidget);
    await tester.tap(find.text('Cancelar notificações'));
    await tester.pumpAndSettle();
    expect(active.disableCalls, 1);
  });

  testWidgets('FR-126 list and remove device', (tester) async {
    await tester.binding.setSurfaceSize(const Size(900, 1400));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final api = _FakeApi(subscriptions: [
      device(1, 'um'),
      device(2, 'dois'),
    ]);
    await _pumpScreen(tester,
        api: api, service: _FakePushService(current: PushState.active));

    expect(find.textContaining('Aparelhos inscritos'), findsOneWidget);
    expect(find.textContaining('push.e25.test/um'), findsOneWidget);
    expect(find.textContaining('push.e25.test/dois'), findsOneWidget);

    await tester.tap(find.byTooltip('Remover aparelho').first);
    await tester.pumpAndSettle();

    expect(api.deleted, ['/push/subscriptions/1']);
    expect(find.textContaining('push.e25.test/um'), findsNothing);
    expect(find.textContaining('push.e25.test/dois'), findsOneWidget,
        reason: 'o aparelho removido não afeta os demais');
  });
}
