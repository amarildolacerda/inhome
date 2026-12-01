'use strict';

// 00027 (E025, FR-119..FR-124): Web Push com VAPID próprio. O par de chaves
// nasce na primeira leitura e vive em platform_settings (AD-003); as
// inscrições vivem no banco do domínio (FR-119). A entrega é best-effort por
// inscrição (AD-006): o transporte entra por `sendFn`, então nenhum teste
// abre rede e o fluxo de origem só observa um retorno agregado. `web-push` é
// exigido apenas no envio real (HINT-004).

const crypto = require('node:crypto');

const ENDPOINT_MAX = 2048;
const KEY_RE = /^[A-Za-z0-9_-]{10,}$/;
const SEND_TIMEOUT_MS = 5000;
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:push@project-manager.local';

function httpError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  if (code) error.code = code;
  return error;
}

// Par P-256 em base64url: a SPKI pública termina no ponto não comprimido de
// 65 bytes (0x04 || X || Y) e a PKCS8 privada nos 32 bytes do escalar —
// formato que o `web-push` aceita direto como VAPID key.
function generateVapidPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicDer = publicKey.export({ type: 'spki', format: 'der' });
  const privateDer = privateKey.export({ type: 'pkcs8', format: 'der' });
  return {
    publicKey: publicDer.subarray(publicDer.length - 65).toString('base64url'),
    privateKey: privateDer.subarray(privateDer.length - 32).toString('base64url'),
  };
}

// AD-003: primeira leitura gera e persiste; as demais só leem. A escrita usa
// UPSERT para que duas leituras concorrentes terminem com o mesmo par.
function vapidKeys() {
  const platform = require('../config/database').getPlatformDb();
  const row = platform.get('SELECT value FROM platform_settings WHERE key = ?', ['vapid_pair']);
  if (row) {
    try {
      const parsed = JSON.parse(row.value);
      if (parsed?.publicKey && parsed?.privateKey) return parsed;
    } catch {
      // par corrompido: regenera abaixo (o UPSERT substitui a linha).
    }
  }
  const pair = generateVapidPair();
  platform.run(
    `INSERT INTO platform_settings(key, value) VALUES ('vapid_pair', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
    [JSON.stringify(pair)]
  );
  return pair;
}

// FR-119: chave pública para o navegador criar a inscrição.
function publicKey() {
  return vapidKeys().publicKey;
}

function validateSubscription(body) {
  const endpoint = body?.endpoint;
  const keys = body?.keys;
  if (typeof endpoint !== 'string' || !endpoint.startsWith('https://') || endpoint.length > ENDPOINT_MAX) {
    throw httpError(400, 'endpoint must be an https URL', 'PUSH_ENDPOINT_INVALID');
  }
  if (
    !keys ||
    typeof keys.p256dh !== 'string' ||
    typeof keys.auth !== 'string' ||
    !KEY_RE.test(keys.p256dh) ||
    !KEY_RE.test(keys.auth)
  ) {
    throw httpError(400, 'keys.p256dh and keys.auth are required', 'PUSH_KEYS_INVALID');
  }
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

function formatSubscription(row) {
  return {
    id: row.id,
    endpoint: row.endpoint,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
  };
}

// FR-119/FR-126: grava por endpoint. Um aparelho que troca de conta na mesma
// sessão re-registra o endpoint para o usuário corrente (ON CONFLICT só
// atualiza dono, chaves e last_seen_at — o id do aparelho é preservado).
function saveSubscription(db, userId, body) {
  const subscription = validateSubscription(body);
  const now = new Date().toISOString();
  db.run(
    `INSERT INTO push_subscriptions(user_id, endpoint, p256dh, auth, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET
         user_id = excluded.user_id,
         p256dh = excluded.p256dh,
         auth = excluded.auth,
         last_seen_at = excluded.last_seen_at`,
    [Number(userId), subscription.endpoint, subscription.p256dh, subscription.auth, now, now]
  );
  const row = db.get('SELECT * FROM push_subscriptions WHERE endpoint = ?', [subscription.endpoint]);
  return formatSubscription(row);
}

function listSubscriptions(db, userId) {
  return db
    .all('SELECT * FROM push_subscriptions WHERE user_id = ? ORDER BY id', [Number(userId)])
    .map(formatSubscription);
}

// FR-126: remoção individual, sempre escopada ao dono.
function removeSubscription(db, userId, id) {
  const numeric = Number(id);
  if (!Number.isInteger(numeric) || numeric <= 0) return false;
  const result = db.run('DELETE FROM push_subscriptions WHERE id = ? AND user_id = ?', [
    numeric,
    Number(userId),
  ]);
  return result.changes > 0;
}

// FR-123: opt-in por usuário — só quem tem linha no domínio é alcançado.
function activeSubscriptionCount(db) {
  return Number(db.get('SELECT COUNT(*) AS c FROM push_subscriptions')?.c || 0);
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error('push send timed out');
      error.code = 'PUSH_TIMEOUT';
      reject(error);
    }, ms);
    timer.unref?.();
  });
  return Promise.race([Promise.resolve(promise), timeout]).finally(() => clearTimeout(timer));
}

// Transporte real: só é montado quando nenhum `sendFn` chega (HINT-004).
function defaultSendFn() {
  const webpush = require('web-push');
  const keys = vapidKeys();
  return (subscription, payload) =>
    webpush.sendNotification(
      { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
      payload,
      {
        vapidDetails: { subject: VAPID_SUBJECT, publicKey: keys.publicKey, privateKey: keys.privateKey },
        timeout: SEND_TIMEOUT_MS,
      }
    );
}

// FR-120/FR-121/FR-124: um push por inscrição, falha isolada por aparelho.
// 404/410 apagam a inscrição em silêncio e não contam como falha de envio.
async function sendToUser(db, userId, payload, options = {}) {
  const send = options.sendFn || defaultSendFn();
  const timeoutMs = options.timeoutMs ?? SEND_TIMEOUT_MS;
  const rows = db.all('SELECT * FROM push_subscriptions WHERE user_id = ?', [Number(userId)]);
  const result = { sent: 0, failed: 0, removed: 0 };
  for (const row of rows) {
    try {
      await withTimeout(send(row, payload), timeoutMs);
      result.sent += 1;
    } catch (error) {
      const status = Number(error?.statusCode ?? error?.status);
      if (status === 404 || status === 410) {
        db.run('DELETE FROM push_subscriptions WHERE id = ?', [row.id]);
        result.removed += 1;
      } else {
        result.failed += 1;
      }
    }
  }
  return result;
}

// FR-123: fan-out do domínio — só usuários com inscrição ativa.
async function sendToDomain(db, payload, options = {}) {
  const totals = { sent: 0, failed: 0, removed: 0 };
  const owners = db.all('SELECT DISTINCT user_id FROM push_subscriptions');
  for (const owner of owners) {
    const result = await sendToUser(db, owner.user_id, payload, options);
    totals.sent += result.sent;
    totals.failed += result.failed;
    totals.removed += result.removed;
  }
  return totals;
}

// FR-120/FR-124: atribuição e reatribuição. Nunca lança — a rota só observa
// o retorno depois do commit da tarefa.
async function notifyAssignment({ db, task, assigneeId, options = {} }) {
  const empty = { sent: 0, failed: 0, removed: 0 };
  if (!assigneeId || !task) return empty;
  try {
    const payload = JSON.stringify({
      title: 'Tarefa atribuída',
      body: task.title,
      tag: `task-${task.id}`,
      url: `/?task=${task.id}`,
      data: { taskId: task.id, contractId: task.contract_id },
    });
    return await sendToUser(db, assigneeId, payload, options);
  } catch {
    return empty;
  }
}

module.exports = {
  publicKey,
  vapidKeys,
  saveSubscription,
  listSubscriptions,
  removeSubscription,
  activeSubscriptionCount,
  sendToUser,
  sendToDomain,
  notifyAssignment,
  validateSubscription,
};
