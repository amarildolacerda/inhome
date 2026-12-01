// 00027 E025 (FR-116/FR-117/FR-125/FR-127) — shell PWA.
//
// Os testes leem os arquivos publicados em `web/`: manifesto, registro do
// service worker e as políticas do próprio `sw.js`. Roda no SDK do Docker
// (ghcr.io/cirruslabs/flutter:stable).

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('FR-116 manifest', () {
    final manifest = jsonDecode(File('web/manifest.json').readAsStringSync())
        as Map<String, dynamic>;

    expect(manifest['display'], 'standalone');
    expect(manifest['name'], isNotEmpty);
    expect(manifest['short_name'], isNotEmpty);
    expect(manifest['start_url'], isNotEmpty);
    expect(manifest['theme_color'], '#4338CA');
    expect(manifest['background_color'], '#4338CA');

    final icons = (manifest['icons'] as List).cast<Map<String, dynamic>>();
    final sizes = icons.map((icon) => icon['sizes']).toSet();
    expect(sizes, contains('192x192'));
    expect(sizes, contains('512x512'));
    for (final icon in icons) {
      final source = File('web/${icon['src']}');
      expect(source.existsSync(), isTrue,
          reason: 'ícone ${icon['src']} publicado');
      expect(source.lengthSync(), greaterThan(0));
    }
  });

  test('FR-117 service worker', () {
    final index = File('web/index.html').readAsStringSync();
    expect(index, contains('rel="manifest"'));
    expect(index, contains('manifest.json'));
    expect(index, contains('serviceWorker'));
    expect(index, contains('sw.js'));

    final sw = File('web/sw.js').readAsStringSync();
    expect(sw, contains("addEventListener('push'"));
    expect(sw, contains('showNotification'));
    expect(sw, contains("addEventListener('notificationclick'"));
    expect(sw, contains('notification.close()'));
    // O registro do Flutter nunca troca o casco: toda chamada para o service
    // worker do bootstrap é reescrita para sw.js.
    expect(File('web/index.html').readAsStringSync(),
        contains('flutter_service_worker.js'));
  });

  test('FR-125 shell cache excludes api', () {
    final sw = File('web/sw.js').readAsStringSync();
    expect(sw, contains("addEventListener('fetch'"));
    expect(sw, contains("startsWith('/api')"),
        reason: 'respostas de /api ficam fora do cache');
    expect(sw, contains('caches.'));
    expect(sw, contains('caches.open'));
    expect(sw, isNot(contains("cache.put('/api")));
  });

  test('FR-127 notificationclick', () {
    final sw = File('web/sw.js').readAsStringSync();
    expect(sw, contains("addEventListener('notificationclick'"));
    expect(sw, contains('notification.close()'));
    expect(sw, contains('clients.matchAll'));
    expect(sw, contains('.focus()'));
    expect(sw, contains('openWindow'));
    expect(sw, contains('notification.data'));
  });
}
