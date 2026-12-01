'use strict';

// 00027 (E025, FR-119/FR-126): superfície de push. Sessão de domínio com
// JWT + scopeDomain (inscrição nunca cruza domínio) e matriz de papéis da
// tela Notificações (admin, gestor, prestador — AD-008).

const express = require('express');
const router = express.Router();
const { authenticateToken, requireRole, scopeDomain } = require('../middleware/auth');
const { getDomainDb } = require('../config/database');
const push = require('../services/push');

const ROLES = ['admin', 'gestor', 'prestador'];

function sendError(res, error) {
  res.status(error.status || 500).json(error.code ? { error: error.message, code: error.code } : { error: error.message });
}

router.use(authenticateToken);
router.use(scopeDomain());

// FR-119: chave pública VAPID do aplicativo (par gerado na primeira leitura).
router.get('/public-key', requireRole(...ROLES), (req, res) => {
  try {
    res.json({ publicKey: push.publicKey() });
  } catch (error) {
    sendError(res, error);
  }
});

// FR-126: aparelhos do usuário da sessão.
router.get('/subscriptions', requireRole(...ROLES), (req, res) => {
  try {
    const db = getDomainDb(req.user.domainId);
    res.json({ subscriptions: push.listSubscriptions(db, req.user.id) });
  } catch (error) {
    sendError(res, error);
  }
});

// FR-119: grava a inscrição do aparelho; payload inválido responde 400 com
// code estável antes de qualquer escrita.
router.post('/subscriptions', requireRole(...ROLES), (req, res) => {
  try {
    const db = getDomainDb(req.user.domainId);
    const subscription = push.saveSubscription(db, req.user.id, req.body || {});
    res.status(201).json({ subscription });
  } catch (error) {
    sendError(res, error);
  }
});

// FR-126: remove um aparelho do usuário da sessão; alheio ou inexistente => 404.
router.delete('/subscriptions/:id', requireRole(...ROLES), (req, res) => {
  try {
    const db = getDomainDb(req.user.domainId);
    if (!push.removeSubscription(db, req.user.id, req.params.id)) {
      return res.status(404).json({ error: 'Subscription not found', code: 'PUSH_SUBSCRIPTION_NOT_FOUND' });
    }
    res.status(204).end();
  } catch (error) {
    sendError(res, error);
  }
});

module.exports = router;
