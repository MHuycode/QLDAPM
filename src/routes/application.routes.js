import {
  studentApplicationGuard,
  getStudentRooms,
  getStudentApplications,
  postStudentApplication,
  cancelStudentApplication,
} from '../controllers/application.controller.js';

export function applicationRoutes(app, auth) {
  app.get('/api/student/rooms', auth, studentApplicationGuard, getStudentRooms);
  app.get('/api/student/applications', auth, studentApplicationGuard, getStudentApplications);
  app.post('/api/student/applications', auth, studentApplicationGuard, postStudentApplication);
  app.post('/api/student/applications/:id/cancel', auth, studentApplicationGuard, cancelStudentApplication);
}
