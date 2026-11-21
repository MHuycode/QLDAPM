import { hideListEntryInDb } from '../models/request-visibility.model.js';

export const visibilityRouteDefinitions = [
  {
    route: '/api/staff/applications/:id/list-entry',
    target: 'housing_applications',
    hidden: 'application_hidden',
    key: 'application_id',
    done: ['completed', 'approved', 'rejected', 'cancelled'],
    staffOnly: true,
  },
  {
    route: '/api/student/stays/:id/list-entry',
    target: 'residence_stays',
    hidden: 'stay_hidden',
    key: 'stay_id',
    done: ['ended'],
    studentOnly: true,
  },
  {
    route: '/api/student/applications/:id/list-entry',
    target: 'housing_applications',
    hidden: 'application_hidden',
    key: 'application_id',
    done: ['completed', 'approved', 'rejected', 'cancelled'],
    studentOnly: true,
  },
  {
    route: '/api/support/tickets/:id/list-entry',
    target: 'support_tickets',
    hidden: 'support_hidden',
    key: 'ticket_id',
    done: ['closed', 'rejected', 'cancelled'],
  },
  {
    route: '/api/stay-requests/:id/list-entry',
    target: 'stay_requests',
    hidden: 'stay_request_hidden',
    key: 'request_id',
    done: ['approved', 'rejected', 'cancelled'],
  },
  {
    route: '/api/staff/stays/:id/list-entry',
    target: 'residence_stays',
    hidden: 'stay_hidden',
    key: 'stay_id',
    done: ['ended'],
    staffOnly: true,
  },
];

export function createDeleteListEntryController(type) {
  return async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ message: 'Mã yêu cầu không hợp lệ.' });
    if (type.studentOnly && req.user.role !== 'student') {
      return res.status(403).json({ message: 'Chỉ sinh viên được xóa hồ sơ khỏi danh sách của mình.' });
    }
    if (type.staffOnly && !['manager', 'admin'].includes(req.user.role)) {
      return res.status(403).json({ message: 'Chỉ quản lý hoặc admin được xóa hồ sơ khỏi danh sách.' });
    }
    const result = await hideListEntryInDb(req.user, req.params.id, type);
    res.status(result.status).json(result.body);
  };
}
