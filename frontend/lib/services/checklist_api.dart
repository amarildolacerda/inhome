// 00028 E026 (FR-128/FR-130/FR-134) — cliente das rotas de checklist.
//
// Uma instância por chamada, como as demais fachadas do app: nada de estado
// compartilhado entre telas. Os testes injetam uma subclasse de ApiService.

import 'api_service.dart';

class ChecklistApi {
  ChecklistApi([ApiService? api]) : _api = api ?? ApiService();

  final ApiService _api;

  /// Modelo da finalidade — `null` quando nunca foi criado (FR-128).
  Future<Map<String, dynamic>?> purposeChecklist(int purposeId) async {
    final result = await _api.get('/purposes/$purposeId/checklist');
    final checklist = result['checklist'];
    return checklist is Map ? checklist.cast<String, dynamic>() : null;
  }

  /// PUT substitui o modelo inteiro e seus itens (FR-128/FR-129).
  Future<Map<String, dynamic>> savePurposeChecklist(
    int purposeId, {
    required List<Map<String, dynamic>> items,
  }) async {
    final result = await _api.put(
      '/purposes/$purposeId/checklist',
      body: {'items': items},
    );
    return (result['checklist'] as Map).cast<String, dynamic>();
  }

  /// Ativa/desativa sem apagar itens nem respostas (FR-130).
  Future<Map<String, dynamic>> setPurposeChecklistActive(
    int purposeId,
    bool active,
  ) async {
    final result = await _api.patch(
      '/purposes/$purposeId/checklist/status',
      body: {'active': active},
    );
    return (result['checklist'] as Map).cast<String, dynamic>();
  }

  /// Itens vigentes + última rodada respondida da tarefa (FR-134).
  Future<Map<String, dynamic>> taskChecklist(int taskId) =>
      _api.get('/tasks/$taskId/checklist');
}
