import {
  staffResidenceGuard,
  getStaffStays,
  getStudentStays,
  getStaffStayOptions,
  postStaffStayAction,
} from '../controllers/residence.controller.js';

export function residenceRoutes(app, auth) {
  app.get('/api/staff/stays', auth, staffResidenceGuard, getStaffStays);
  app.get('/api/student/stays', auth, getStudentStays);
  app.get('/api/staff/stays/:id/options', auth, staffResidenceGuard, getStaffStayOptions);
  app.post('/api/staff/stays/:id/action', auth, staffResidenceGuard, postStaffStayAction);
}
