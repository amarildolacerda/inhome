// 00027 E025 — ponte entre o Flutter Web e o Web Push do navegador (FR-118).
//
// O Dart fala com este objeto via dart:js_interop (PushService web). Toda
// promessa devolve string JSON: `{"state": "..."}` e, quando a inscrição nasce,
// também `{"subscription": {"endpoint", "keys"}}`. `state` usa o mesmo
// vocabulário do enum PushState do Dart.

(function () {
  'use strict';

  function supported() {
    return (
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window
    );
  }

  function permission() {
    return supported() ? Notification.permission : 'unsupported';
  }

  // `navigator.serviceWorker.ready` só resolve com um service worker
  // registrado; sem casco (ou com a rede fora) o estado volta como
  // indisponível em vez de deixar a tela pendurada.
  function readyWithTimeout(ms) {
    return Promise.race([
      navigator.serviceWorker.ready,
      new Promise(function (_, reject) {
        setTimeout(function () {
          reject(new Error('service worker not ready'));
        }, ms);
      }),
    ]);
  }

  function urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(base64);
    var output = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
    return output;
  }

  function reply(state, subscription) {
    return JSON.stringify({ state: state, subscription: subscription || null });
  }

  window.AppPush = {
    supported: function () {
      return supported();
    },

    permission: function () {
      return permission();
    },

    // Existe inscrição ativa neste aparelho?
    active: function () {
      if (!supported()) return Promise.resolve(JSON.stringify({ state: 'unsupported' }));
      return readyWithTimeout(4000)
        .then(function (registration) {
          return registration.pushManager.getSubscription();
        })
        .then(function (subscription) {
          return reply(subscription ? 'active' : 'inactive');
        })
        .catch(function () {
          return reply('unsupported');
        });
    },

    // FR-118: pede permissão e cria a inscrição no casco registrado.
    subscribe: function (publicKey) {
      if (!supported()) return Promise.resolve(reply('unsupported'));
      return Notification.requestPermission()
        .then(function (result) {
          if (result !== 'granted') return reply(result === 'denied' ? 'blocked' : 'inactive');
          return readyWithTimeout(4000).then(function (registration) {
            return registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(publicKey),
            });
          });
        })
        .then(function (value) {
          if (typeof value === 'string') return value;
          var json = value.toJSON();
          return reply('active', { endpoint: json.endpoint, keys: json.keys });
        })
        .catch(function () {
          return reply(permission() === 'denied' ? 'blocked' : 'inactive');
        });
    },

    // FR-118: cancela a inscrição deste aparelho. As linhas do backend caem
    // sozinhas quando o envio responde 404/410 (FR-121).
    unsubscribe: function () {
      if (!supported()) return Promise.resolve(reply('unsupported'));
      return readyWithTimeout(4000)
        .then(function (registration) {
          return registration.pushManager.getSubscription();
        })
        .then(function (subscription) {
          if (!subscription) return reply('inactive');
          return subscription.unsubscribe().then(function () {
            return reply('inactive');
          });
        })
        .catch(function () {
          return reply('inactive');
        });
    },
  };
})();
