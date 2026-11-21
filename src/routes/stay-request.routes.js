import {
  studentStayRequestGuard,
  staffStayRequestGuard,
  getChangeOptions,
  getStudentStayRequests,
  getStaffStayRequests,
  postStayRequest,
  cancelStayRequest,
  reviewStayRequest,
} from '../controllers/stay-request.controller.js';

export function stayRequestRoutes(app, auth) {
  app.get('/api/student/stays/:id/change-options', auth, studentStayRequestGuard, getChangeOptions);
  app.get('/api/student/stay-requests', auth, studentStayRequestGuard, getStudentStayRequests);
  app.get('/api/staff/stay-requests', auth, staffStayRequestGuard, getStaffStayRequests);
  app.post('/api/student/stays/:id/requests', auth, studentStayRequestGuard, postStayRequest);
  app.post('/api/student/stay-requests/:id/cancel', auth, studentStayRequestGuard, cancelStayRequest);
  app.post('/api/staff/stay-requests/:id/review', auth, staffStayRequestGuard, reviewStayRequest);
}
