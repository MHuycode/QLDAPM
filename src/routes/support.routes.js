import {
  studentSupportGuard,
  staffSupportGuard,
  getTickets,
  getTicketDetail,
  postTicket,
  patchStaffTicket,
  postStudentTicketAction,
} from '../controllers/support.controller.js';

export function supportRoutes(app, auth) {
  app.get('/api/support/tickets', auth, getTickets);
  app.get('/api/support/tickets/:id', auth, getTicketDetail);
  app.post('/api/support/tickets', auth, studentSupportGuard, postTicket);
  app.patch('/api/support/tickets/:id', auth, staffSupportGuard, patchStaffTicket);
  app.post('/api/support/tickets/:id/action', auth, studentSupportGuard, postStudentTicketAction);
}
