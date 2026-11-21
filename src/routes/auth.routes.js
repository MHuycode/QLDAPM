import { auth, adminOnly, authLimit } from '../middlewares/auth.middleware.js';
import {
  register,
  login,
  logout,
  getMe,
  patchMe,
  patchMyPassword,
  getDashboard,
  getManagerRequests,
  handleReviewManagerRequest,
} from '../controllers/auth.controller.js';

export function authRoutes(app) {
  app.post('/api/auth/register', authLimit, register);
  app.post('/api/auth/login', authLimit, login);
  app.post('/api/auth/logout', auth, logout);
  app.get('/api/me', auth, getMe);
  app.patch('/api/me', auth, patchMe);
  app.patch('/api/me/password', auth, authLimit, patchMyPassword);
  app.get('/api/dashboard', auth, getDashboard);
  app.get('/api/admin/manager-requests', auth, adminOnly, getManagerRequests);
  app.post('/api/admin/manager-requests/:id/review', auth, adminOnly, handleReviewManagerRequest);
}
