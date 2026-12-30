// 00029 (E027): seção Alterações do detalhe de contrato. Cobre o gate de
// papel na UI (FR-141), a timeline newest-first com rótulo PT e anterior →
// novo (FR-140) e os filtros de campo/autor com paginação por cursor (FR-142).

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:project_manager/models/contract.dart';
import 'package:project_manager/screens/contract_detail_screen.dart';
import 'package:project_manager/services/api_service.dart';

Map<String, dynamic> _entry({
  required int id,
  required String field,
  required String label,
  required String oldValue,
  required String newValue,
  required int authorId,
  required String author,
  required String at,
}) {
  return {
    'id': id,
    'field': field,
    'field_label': label,
    'old_value': oldValue,
    'new_value': newValue,
    'author_id': authorId,
    'author_name': author,
    'created_at': at,
  };
}

class _FakeTrailApi extends ApiService {
  _FakeTrailApi({required this.roleValue});

  final String? roleValue;
  final List<String> gets = [];

  @override
  Future<String?> get role async => roleValue;

  @override
  Future<Map<String, dynamic>> get(String endpoint) async {
    gets.add(endpoint);
    if (endpoint.contains('/tasks?contract_id=')) return {'tasks': <dynamic>[]};
    if (endpoint.contains('/trail')) {
      if (endpoint.contains('cursor=')) {
        return {
          'entries': [
            _entry(
              id: 9,
              field: 'prestadores',
              label: 'Prestadores',
              oldValue: '—',
              newValue: 'Paulo',
              authorId: 1,
              author: 'Eva',
              at: '2026-12-01 09:00:00',
            ),
          ],
          'next_cursor': null,
          'limit': 50,
        };
      }
      return {
        'entries': [
          _entry(
            id: 5,
            field: 'forecast_date',
            label: 'Previsão',
            oldValue: '2026-12-31',
            newValue: '2027-03-31',
            authorId: 2,
            author: 'Gilda',
            at: '2026-12-02 10:30:00',
          ),
          _entry(
            id: 4,
            field: 'name',
            label: 'Nome',
            oldValue: 'Contrato A',
            newValue: 'Contrato B',
            authorId: 1,
            author: 'Eva',
            at: '2026-12-02 10:00:00',
          ),
        ],
        'next_cursor': '2026-12-02 10:00:00|4',
        'limit': 50,
      };
    }
    return <String, dynamic>{};
  }
}

Contract _contract() => const Contract(
      id: 7,
      name: 'Contrato Trilha',
      startDate: '2026-01-01',
      forecastDate: '2026-12-31',
      status: 'vigente',
      dbStatus: 'vigente',
    );

Future<_FakeTrailApi> _pump(WidgetTester tester,
    {required String? role}) async {
  tester.view.physicalSize = const Size(1200, 2000);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final api = _FakeTrailApi(roleValue: role);
  await tester.pumpWidget(MaterialApp(
    home: ContractDetailScreen(
      contract: _contract(),
      api: api,
      onBack: () {},
    ),
  ));
  await tester.pumpAndSettle();
  return api;
}

Future<void> _expandTrail(WidgetTester tester) async {
  await tester.tap(find.text('Contrato'));
  await tester.pumpAndSettle();
  await tester.ensureVisible(find.byKey(const ValueKey('trail-section')));
  await tester.tap(find.byKey(const ValueKey('trail-section')));
  await tester.pumpAndSettle();
}

Finder _trailDropdowns(WidgetTester tester) => find.descendant(
      of: find.byKey(const ValueKey('trail-section')),
      matching: find.byWidgetPredicate((w) => w is DropdownButton),
    );

void main() {
  testWidgets(
      'FR-140: admin vê a timeline newest-first com rótulo e anterior → novo',
      (tester) async {
    await _pump(tester, role: 'admin');
    await _expandTrail(tester);
    expect(find.text('Alterações'), findsOneWidget);
    expect(find.text('2 alteração(ões)'), findsOneWidget);
    expect(find.text('Previsão: 2026-12-31 → 2027-03-31'), findsOneWidget);
    expect(find.text('Nome: Contrato A → Contrato B'), findsOneWidget);
    expect(find.text('Gilda · 02/12/2026 10:30'), findsOneWidget);
    expect(find.text('Eva · 02/12/2026 10:00'), findsOneWidget);

    // Mais recente primeiro: Previsão acima de Nome.
    final newest =
        tester.getTopLeft(find.text('Previsão: 2026-12-31 → 2027-03-31'));
    final older = tester.getTopLeft(find.text('Nome: Contrato A → Contrato B'));
    expect(newest.dy, lessThan(older.dy));
  });

  testWidgets('FR-141: prestador não recebe a seção de alterações',
      (tester) async {
    await _pump(tester, role: 'prestador');
    expect(find.text('Alterações'), findsNothing);
    expect(find.byKey(const ValueKey('trail-section')), findsNothing);
  });

  testWidgets('FR-142: filtros de campo e autor consultam a API parametrizados',
      (tester) async {
    final api = await _pump(tester, role: 'gestor');
    await _expandTrail(tester);

    final dropdowns = _trailDropdowns(tester);
    expect(dropdowns, findsNWidgets(2));

    await tester.tap(dropdowns.at(0));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Nome').last);
    await tester.pumpAndSettle();
    expect(api.gets.last, contains('field=name'));

    await tester.tap(dropdowns.at(1));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Gilda').last);
    await tester.pumpAndSettle();
    expect(api.gets.last, contains('field=name'));
    expect(api.gets.last, contains('author=2'));
  });

  testWidgets('FR-142: carregar mais leva o cursor da página seguinte',
      (tester) async {
    final api = await _pump(tester, role: 'admin');
    await _expandTrail(tester);

    await tester.tap(find.text('Carregar mais'));
    await tester.pumpAndSettle();

    expect(api.gets.last, contains('cursor='));
    expect(find.text('3 alteração(ões)'), findsOneWidget);
    expect(find.text('Prestadores: — → Paulo'), findsOneWidget);
    expect(find.text('Carregar mais'), findsNothing, reason: 'última página');
  });
}
