import {
  listSupportTickets,
  getSupportTicketDetail,
  createSupportTicketInDb,
  changeSupportTicketInDb,
} from '../models/support.model.js';

export const studentSupportGuard = (req, res, next) => {
  if (req.user.role !== 'student') return res.status(403).json({ message: 'Chức năng gửi yêu cầu dành cho sinh viên.' });
  next();
};

export const staffSupportGuard = (req, res, next) => {
  if (!['admin', 'manager'].includes(req.user.role)) {
    return res.status(403).json({ message: 'Bạn không có quyền xử lý yêu cầu hỗ trợ.' });
  }
  next();
};

const canRead = (user, t) =>
  (user.role === 'student' && user.id === t.student_id) ||
  (!t.departed_at && (user.role === 'admin' || (user.role === 'manager' && user.area === t.area_code)));

export async function getTickets(req, res) {
  const where = ['NOT EXISTS (SELECT 1 FROM support_hidden hidden WHERE hidden.ticket_id=t.id AND hidden.user_id=?)'];
  const params = [req.user.id];
  if (req.user.role === 'student') {
    where.push('t.student_id=?');
    params.push(req.user.id);
  } else if (req.user.role === 'manager') {
    where.push('t.area_code=?');
    params.push(req.user.area);
  } else if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Không có quyền truy cập.' });
  }
  if (req.user.role !== 'student') where.push('t.departed_at IS NULL');
  if (req.query.status) {
    where.push('t.status=?');
    params.push(String(req.query.status));
  }
  if (req.query.category) {
    where.push('t.category=?');
    params.push(String(req.query.category));
  }
  if (req.query.q) {
    where.push('(LOCATE(?,t.title)>0 OR LOCATE(?,u.student_code)>0 OR LOCATE(?,t.room_code)>0)');
    params.push(...Array(3).fill(String(req.query.q).slice(0, 150)));
  }
  const data = await listSupportTickets(req.user, where, params);
  res.json(data);
}

export async function getTicketDetail(req, res) {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ message: 'Mã yêu cầu không hợp lệ.' });
  const data = await getSupportTicketDetail(req.params.id);
  if (!data || !canRead(req.user, data.ticket)) {
    return res.status(404).json({ message: 'Yêu cầu không tồn tại hoặc bạn không có quyền xem.' });
  }
  res.json(data);
}

export async function postTicket(req, res) {
  const { title, description, category, priority = 'normal' } = req.body;
  if (
    typeof title !== 'string' ||
    title.trim().length < 5 ||
    title.trim().length > 150 ||
    typeof description !== 'string' ||
    description.trim().length < 10 ||
    description.trim().length > 2000 ||
    !['damage', 'repair', 'other'].includes(category) ||
    !['normal', 'urgent'].includes(priority)
  ) {
    return res.status(400).json({
      message: 'Tiêu đề 5–150 ký tự, mô tả 10–2.000 ký tự; chọn loại yêu cầu và mức độ hợp lệ.',
    });
  }
  const result = await createSupportTicketInDb(req.user.id, { title, description, category, priority });
  res.status(result.status).json(result.body);
}

async function handleTicketChange(req, res, studentAction) {
  const { status, note = '', assignedTo, version, action } = req.body;
  if (
    !/^\d+$/.test(req.params.id) ||
    !Number.isInteger(version) ||
    version < 1 ||
    typeof note !== 'string' ||
    note.trim().length > 2000 ||
    (!studentAction && note.trim().length < 2) ||
    (studentAction && !['cancel', 'confirm'].includes(action))
  ) {
    return res.status(400).json({ message: 'Thao tác không hợp lệ. Phản hồi của quản lý cần từ 2–2.000 ký tự.' });
  }
  const result = await changeSupportTicketInDb(
    req.user,
    req.params.id,
    { status, note, assignedTo, version, action },
    studentAction,
    canRead
  );
  res.status(result.status).json(result.body);
}

export const patchStaffTicket = (req, res) => handleTicketChange(req, res, false);
export const postStudentTicketAction = (req, res) => handleTicketChange(req, res, true);
