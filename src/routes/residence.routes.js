import {
  staffResidenceGuard,
  getStaffStays,
  getStudentStays,
  getStudentStayHistory,
  getStaffStayOptions,
  postStaffStayAction,
} from '../controllers/residence.controller.js';
import { getHistoryStudents, getHistoryDetails } from '../controllers/stay-history.controller.js';

export function residenceRoutes(app, auth) {
  app.get('/api/staff/stay-history/students', auth, staffResidenceGuard, getHistoryStudents);
  app.get('/api/staff/stay-history/students/:studentId', auth, staffResidenceGuard, getHistoryDetails);
  app.get('/api/staff/stays', auth, staffResidenceGuard, getStaffStays);
  app.get('/api/student/stays', auth, getStudentStays);
  app.get('/api/student/stays/history', auth, getStudentStayHistory);
  app.get('/api/staff/stays/:id/options', auth, staffResidenceGuard, getStaffStayOptions);
  app.post('/api/staff/stays/:id/action', auth, staffResidenceGuard, postStaffStayAction);
}
