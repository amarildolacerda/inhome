// 00031 (E029): kanban por contrato — arrastar válido chama o PATCH de
// status existente e o cartão fica na coluna nova; soltar pulando etapa
// devolve o cartão com aviso sem chamar a API; recusa do servidor também
// devolve; soltar em "Concluída" abre o formulário de conclusão atual e
// cancelar mantém o status sem PATCH; contrato encerrado é somente
// leitura; filtro por prestador é no cliente.
//
// Roda no SDK do Docker (ghcr.io/cirruslabs/flutter:stable), como os
// demais testes de widget.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:project_manager/models/task.dart';
import 'package:project_manager/services/api_service.dart';
import 'package:project_manager/widgets/contract_kanban.dart';

/// Fachada de sessão + PATCH: papel/usuário fixos, grava as chamadas e
/// pode recusar o PATCH como o servidor (TASK_INVALID_FLOW/403).
class _FakeApi extends ApiService {
  _FakeApi({this.roleValue = 'gestor', this.userId = 3, this.patchError});

  final String? roleValue;
  final int? userId;
  final Object? patchError;
  final List<Map<String, dynamic>> patches = [];

  @override
  Future<String?> get role async => roleValue;

  @override
  Future<Map<String, dynamic>?> get currentUser async =>
      userId == null ? null : {'id': userId, 'role': roleValue};

  /// Rodada de checklist (E026) ao ir para Revisão: sem modelo ativo o
  /// movimento segue o fluxo atual.
  @override
  Future<Map<String, dynamic>> get(String endpoint) async {
    return {'checklist': null, 'responses': const <dynamic>[]};
  }

  @override
  Future<Map<String, dynamic>> patch(
    String endpoint, {
    Map<String, dynamic>? body,
  }) async {
    patches.add({'endpoint': endpoint, 'body': body});
    if (patchError != null) throw patchError!;
    return {'task': <String, dynamic>{}};
  }
}

Task _task({
  required int id,
  required String title,
  required String status,
  int? assigneeId = 7,
  String? assigneeName = 'Ana Prestadora',
}) =>
    Task(
      id: id,
      contractId: 1,
      title: title,
      status: status,
      priority: 'high',
      assigneeId: assigneeId,
      assigneeName: assigneeName,
      dueDate: '2027-01-10',
    );

List<Task> _tasks() => [
      _task(id: 1, title: 'Roçar a área sul', status: Task.toDo),
      _task(
        id: 2,
        title: 'Podar a cerca viva',
        status: Task.review,
        assigneeId: 8,
        assigneeName: 'Beto Prestador',
      ),
    ];

Future<List<int>> _pumpKanban(
  WidgetTester tester,
  _FakeApi api, {
  List<Task>? tasks,
  bool readOnly = false,
}) async {
  final counter = <int>[0];
  await tester.binding.setSurfaceSize(const Size(1400, 900));
  addTearDown(() => tester.binding.setSurfaceSize(null));
  await tester.pumpWidget(
    MaterialApp(
      home: Scaffold(
        body: ContractKanban(
          tasks: tasks ?? _tasks(),
          api: api,
          readOnly: readOnly,
          onChanged: () => counter[0]++,
        ),
      ),
    ),
  );
  // initState resolve papel e id — dois pulsos até o estado assentar.
  await tester.pump();
  await tester.pump();
  return counter;
}

Finder _column(String status) => find.byKey(ValueKey('kanban-column-$status'));

Finder _cardIn(String status, String title) => find.descendant(
      of: _column(status),
      matching: find.text(title),
    );

/// Long press (gesto do LongPressDraggable) + arrastar até a coluna alvo.
Future<void> _dragTo(
  WidgetTester tester,
  String title,
  String targetStatus,
) async {
  final gesture =
      await tester.startGesture(tester.getCenter(find.text(title)));
  await tester.pump(const Duration(milliseconds: 600));
  await gesture.moveTo(tester.getCenter(_column(targetStatus)));
  await tester.pump();
  await gesture.up();
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('colunas do fluxo com título, responsável, prazo e prioridade',
      (tester) async {
    await _pumpKanban(tester, _FakeApi());

    for (final status in Task.flow) {
      expect(_column(status), findsOneWidget);
      expect(find.text(status), findsOneWidget);
    }
    expect(_cardIn(Task.toDo, 'Roçar a área sul'), findsOneWidget);
    expect(find.text('Responsável: Ana Prestadora'), findsOneWidget);
    expect(find.text('Prazo: 10/01/2027'), findsWidgets);
    expect(find.text('Prioridade: Alta'), findsWidgets);
  });

  testWidgets('arrastar válido chama o PATCH e o cartão fica na coluna nova',
      (tester) async {
    final api = _FakeApi();
    final counter = await _pumpKanban(tester, api);

    await _dragTo(tester, 'Roçar a área sul', Task.inProgress);

    expect(api.patches, hasLength(1));
    expect(api.patches.single['endpoint'], '/tasks/1/status');
    final body = api.patches.single['body'] as Map<String, dynamic>;
    expect(body['status'], Task.inProgress);
    expect(_cardIn(Task.inProgress, 'Roçar a área sul'), findsOneWidget);
    expect(_cardIn(Task.toDo, 'Roçar a área sul'), findsNothing);
    expect(counter[0], 1);
  });

  testWidgets('voltar uma etapa também persiste', (tester) async {
    final api = _FakeApi();
    await _pumpKanban(tester, api);

    await _dragTo(tester, 'Podar a cerca viva', Task.inProgress);

    expect(api.patches, hasLength(1));
    final body = api.patches.single['body'] as Map<String, dynamic>;
    expect(body['status'], Task.inProgress);
    expect(_cardIn(Task.inProgress, 'Podar a cerca viva'), findsOneWidget);
  });

  testWidgets('soltar pulando etapa devolve o cartão com aviso, sem PATCH',
      (tester) async {
    final api = _FakeApi();
    final counter = await _pumpKanban(tester, api);

    await _dragTo(tester, 'Roçar a área sul', Task.review);

    expect(api.patches, isEmpty);
    expect(_cardIn(Task.toDo, 'Roçar a área sul'), findsOneWidget);
    expect(
      find.text('Transição inválida: mova uma etapa por vez'),
      findsOneWidget,
    );
    expect(counter[0], 0);
  });

  testWidgets('recusa do servidor devolve o cartão à coluna de origem',
      (tester) async {
    final api = _FakeApi(
      patchError: ApiException('invalid flow', code: 'TASK_INVALID_FLOW'),
    );
    final counter = await _pumpKanban(tester, api);

    await _dragTo(tester, 'Roçar a área sul', Task.inProgress);

    expect(api.patches, hasLength(1));
    expect(_cardIn(Task.toDo, 'Roçar a área sul'), findsOneWidget);
    expect(_cardIn(Task.inProgress, 'Roçar a área sul'), findsNothing);
    expect(
      find.text('Transição inválida: mova uma etapa por vez'),
      findsOneWidget,
    );
    expect(counter[0], 0);
  });

  testWidgets('soltar em Concluída abre o formulário; cancelar mantém',
      (tester) async {
    final api = _FakeApi();
    final counter = await _pumpKanban(tester, api);

    await _dragTo(tester, 'Podar a cerca viva', Task.done);

    // Formulário de conclusão atual, nenhum PATCH ainda.
    expect(find.text('Concluir tarefa'), findsOneWidget);
    expect(api.patches, isEmpty);

    await tester.tap(find.widgetWithText(TextButton, 'Cancelar'));
    await tester.pumpAndSettle();

    expect(api.patches, isEmpty);
    expect(_cardIn(Task.review, 'Podar a cerca viva'), findsOneWidget);
    expect(_cardIn(Task.done, 'Podar a cerca viva'), findsNothing);
    expect(counter[0], 0);
  });

  testWidgets('concluir pelo formulário envia texto no PATCH', (tester) async {
    final api = _FakeApi();
    await _pumpKanban(tester, api);

    await _dragTo(tester, 'Podar a cerca viva', Task.done);
    await tester.enterText(find.byType(TextField), 'Cerca podada');
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, 'Concluir'));
    await tester.pumpAndSettle();

    expect(api.patches, hasLength(1));
    expect(api.patches.single['endpoint'], '/tasks/2/status');
    final body = api.patches.single['body'] as Map<String, dynamic>;
    expect(body['status'], Task.done);
    expect(body['text'], 'Cerca podada');
    expect(_cardIn(Task.done, 'Podar a cerca viva'), findsOneWidget);
  });

  testWidgets('contrato encerrado é somente leitura, sem arrastar',
      (tester) async {
    await _pumpKanban(tester, _FakeApi(), readOnly: true);

    expect(find.byType(LongPressDraggable<Task>), findsNothing);
    expect(
      find.text('Contrato encerrado — quadro somente leitura'),
      findsOneWidget,
    );
    expect(_cardIn(Task.toDo, 'Roçar a área sul'), findsOneWidget);
  });

  testWidgets('prestador só arrasta as próprias tarefas', (tester) async {
    await _pumpKanban(
      tester,
      _FakeApi(roleValue: 'prestador', userId: 7),
    );

    // Só a tarefa da Ana (id 7) tem alça de arrastar; a do Beto, não.
    expect(find.byType(LongPressDraggable<Task>), findsOneWidget);
  });

  testWidgets('filtro por prestador esconde os demais cartões',
      (tester) async {
    await _pumpKanban(tester, _FakeApi());

    await tester.tap(find.byType(DropdownButton<int?>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Beto Prestador').last);
    await tester.pumpAndSettle();

    expect(find.text('Podar a cerca viva'), findsOneWidget);
    expect(find.text('Roçar a área sul'), findsNothing);
  });
}
