import {
  getStudentStayChangeOptions,
  listStudentStayRequests,
  listStaffStayRequests,
  createStayRequestInDb,
  cancelStayRequestInDb,
  reviewStayRequestInDb,
} from '../models/stay-request.model.js';

export const studentStayRequestGuard = (req, res, next) =>
  req.user.role === 'student'
    ? next()
    : res.status(403).json({ message: 'Chỉ sinh viên được gửi yêu cầu chuyển/gia hạn/trả phòng.' });

export const staffStayRequestGuard = (req, res, next) =>
  ['admin', 'manager'].includes(req.user.role)
    ? next()
    : res.status(403).json({ message: 'Chỉ quản lý hoặc admin được xét duyệt yêu cầu.' });

const allowed = (u, r) => u.role === 'admin' || u.area === r.area_code;

export async function getChangeOptions(req, res) {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ message: 'Mã lưu trú không hợp lệ.' });
  const rooms = await getStudentStayChangeOptions(req.params.id, req.user);
  if (!rooms) return res.status(404).json({ message: 'Không có lưu trú đang hoạt động thuộc tài khoản của bạn.' });
  res.json({ rooms });
}

export async function getStudentStayRequests(req, res) {
  const requests = await listStudentStayRequests(req.user.id);
  res.json({ requests });
}

export async function getStaffStayRequests(req, res) {
  const w = ['NOT EXISTS (SELECT 1 FROM stay_request_hidden hidden WHERE hidden.request_id=q.id AND hidden.user_id=?)'];
  const p = [req.user.id];
  if (req.user.role === 'manager') {
    w.push('q.area_code=?');
    p.push(req.user.area);
  }
  if (req.query.status) {
    w.push('q.status=?');
    p.push(String(req.query.status));
  }
  const requests = await listStaffStayRequests(w, p);
  res.json({ requests });
}

export async function postStayRequest(req, res) {
  const { kind, roomId, months, reason } = req.body;
  if (
    !/^\d+$/.test(req.params.id) ||
    !['transfer', 'renew', 'checkout'].includes(kind) ||
    typeof reason !== 'string' ||
    reason.trim().length < 5 ||
    reason.trim().length > 1000 ||
    (kind === 'transfer' && (!Number.isInteger(roomId) || roomId < 1)) ||
    (kind === 'renew' && (!Number.isInteger(months) || months < 1 || months > 12))
  ) {
    return res.status(400).json({ message: 'Chọn yêu cầu hợp lệ, lý do 5–1.000 ký tự; gia hạn 1–12 tháng.' });
  }
  const result = await createStayRequestInDb(req.user.id, req.params.id, { kind, roomId, months, reason });
  res.status(result.status).json(result.body);
}

export async function cancelStayRequest(req, res) {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ message: 'Mã yêu cầu không hợp lệ.' });
  const cancelled = await cancelStayRequestInDb(req.user.id, req.params.id);
  if (!cancelled) return res.status(409).json({ message: 'Chỉ được rút yêu cầu của bạn đang chờ duyệt.' });
  res.json({ message: 'Đã rút yêu cầu.' });
}

export async function reviewStayRequest(req, res) {
  const { action, note = '' } = req.body;
  if (
    !/^\d+$/.test(req.params.id) ||
    !['approve', 'reject'].includes(action) ||
    typeof note !== 'string' ||
    note.length > 1000 ||
    (action === 'reject' && note.trim().length < 2) ||
    ['roomId', 'bedId', 'months'].some(k => k in req.body)
  ) {
    return res.status(400).json({
      message: 'Chỉ duyệt/từ chối đúng yêu cầu của sinh viên, không thay phòng hoặc số tháng. Khi từ chối cần lý do.',
    });
  }
  const result = await reviewStayRequestInDb(req.user, req.params.id, action, note, allowed);
  res.status(result.status).json(result.body);
}
