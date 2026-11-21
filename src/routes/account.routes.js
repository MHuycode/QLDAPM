import {
  getAccounts,
  createAccount,
  updateAccount,
  patchAccountStatus,
  patchAccountPassword,
  deleteAccount,
} from '../controllers/account.controller.js';

export function accountRoutes(app, auth, adminOnly) {
  app.get('/api/admin/accounts', auth, adminOnly, getAccounts);
  app.post('/api/admin/accounts', auth, adminOnly, createAccount);
  app.patch('/api/admin/accounts/:id', auth, adminOnly, updateAccount);
  app.patch('/api/admin/accounts/:id/status', auth, adminOnly, patchAccountStatus);
  app.patch('/api/admin/accounts/:id/password', auth, adminOnly, patchAccountPassword);
  app.delete('/api/admin/accounts/:id', auth, adminOnly, deleteAccount);
}
