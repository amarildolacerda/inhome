// T003 — diálogo da rodada de checklist (00028 E026, FR-131/FR-132).
//
// - renderiza os itens do modelo com a marcação de obrigatório;
// - enviar com obrigatório vazio recusa e mantém o diálogo aberto;
// - texto + foto (seletor injetado) fecham com as entradas do PATCH;
// - Cancelar devolve null (envio abortado).

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:project_manager/utils/picked_file.dart';
import 'package:project_manager/widgets/checklist_round_dialog.dart';

const _items = <Map<String, dynamic>>[
  {'id': 11, 'label': 'Evidência', 'kind': 'text', 'required': true, 'position': 0},
  {'id': 12, 'label': 'Foto', 'kind': 'photo', 'required': true, 'position': 1},
  {'id': 13, 'label': 'Observação', 'kind': 'text', 'required': false, 'position': 2},
];

void main() {
  // Resultado do último open — preenchido no pop do diálogo.
  Future<List<Map<String, dynamic>>?>? result;

  Future<void> open(WidgetTester tester, {ChecklistFilePicker? filePicker}) async {
    result = null;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => ElevatedButton(
              onPressed: () {
                result = ChecklistRoundDialog.open(
                  context,
                  items: _items,
                  filePicker: filePicker,
                );
              },
              child: const Text('abrir'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('abrir'));
    await tester.pumpAndSettle();
  }

  testWidgets('renderiza itens e exige obrigatórios no envio', (tester) async {
    await open(tester);

    expect(find.text('Checklist de envio'), findsOneWidget);
    expect(find.text('Evidência'), findsOneWidget);
    expect(find.text('Foto'), findsOneWidget);
    expect(find.text('Observação'), findsOneWidget);
    expect(find.text('Obrigatório'), findsNWidgets(2));

    // envio sem preencher → recusa local, diálogo continua aberto
    await tester.tap(find.text('Enviar para Revisão'));
    await tester.pumpAndSettle();
    expect(
      find.text('Responda os itens obrigatórios: Evidência, Foto'),
      findsOneWidget,
    );
    expect(find.byType(ChecklistRoundDialog), findsOneWidget);
  });

  testWidgets('fecha com as entradas da rodada quando preenchido',
      (tester) async {
    await open(
      tester,
      filePicker: () async =>
          const PickedFile(name: 'evidencia.png', bytes: [137, 80, 78, 71]),
    );

    await tester.enterText(find.byType(TextField).first, 'Duas demãos');
    await tester.tap(find.text('Selecionar foto'));
    await tester.pumpAndSettle();
    expect(find.text('evidencia.png'), findsOneWidget);

    await tester.tap(find.text('Enviar para Revisão'));
    await tester.pumpAndSettle();
    expect(find.byType(ChecklistRoundDialog), findsNothing);

    final entries = await result;
    expect(entries, isNotNull);
    expect(entries, hasLength(2));
    expect(entries![0], {'item_id': 11, 'text': 'Duas demãos'});
    expect(entries[1]['item_id'], 12);
    final photo = entries[1]['photo'] as Map<String, dynamic>;
    expect(photo['filename'], 'evidencia.png');
    expect(photo['dataBase64'], isA<String>());
  });

  testWidgets('cancelar devolve null', (tester) async {
    await open(tester);

    await tester.tap(find.text('Cancelar'));
    await tester.pumpAndSettle();
    expect(find.byType(ChecklistRoundDialog), findsNothing);
    expect(await result, isNull);
  });
}
