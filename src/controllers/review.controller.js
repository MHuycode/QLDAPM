import {
  listStaffApplications,
  getApplicationOptions,
  reviewApplicationInDb,
} from '../models/review.model.js';

export const staffReviewGuard = (req, res, next) => {
  if (!['manager', 'admin'].includes(req.user.role)) {
    return res.status(403).json({ message: 'Chỉ quản lý hoặc admin được xử lý hồ sơ lưu trú.' });
  }
  next();
};

const allowed = (user, application) => user.role === 'admin' || user.area === application.area_code;

export async function getStaffApplications(req, res) {
  const where = ['NOT EXISTS (SELECT 1 FROM application_hidden hidden WHERE hidden.application_id=h.id AND hidden.user_id=?)'];
  const params = [req.user.id];
  if (req.user.role === 'manager') {
    where.push('h.area_code=?');
    params.push(req.user.area);
  }
  if (req.query.status) {
    where.push('h.status=?');
    params.push(String(req.query.status));
  }
  if (req.query.q) {
    where.push('(LOCATE(?,h.student_name)>0 OR LOCATE(?,h.student_code)>0)');
    params.push(String(req.query.q).slice(0, 100), String(req.query.q).slice(0, 100));
  }
  const applications = await listStaffApplications(where, params);
  res.json({ applications });
}

export async function getStaffApplicationOptions(req, res) {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ message: 'Mã hồ sơ không hợp lệ.' });
  const data = await getApplicationOptions(req.params.id);
  if (!data) return res.status(404).json({ message: 'Hồ sơ không tồn tại.' });
  if (!allowed(req.user, data.application)) {
    return res.status(403).json({ message: 'Hồ sơ không thuộc khu phụ trách.' });
  }
  res.json({ preferredRoom: data.preferredRoom, events: data.events });
}

export async function postStaffApplicationReview(req, res) {
  const { action, note = '' } = req.body;
  if ('bedId' in req.body || 'roomId' in req.body) {
    return res.status(400).json({
      message: 'Không được chọn hoặc đổi phòng/chỗ khi xét duyệt. Chỉ xử lý phòng sinh viên đã đăng kí.',
    });
  }
  if (
    !['approve', 'reject', 'waitlist'].includes(action) ||
    typeof note !== 'string' ||
    note.length > 1000 ||
    (action === 'reject' && !note.trim())
  ) {
    return res.status(400).json({ message: 'Chọn thao tác hợp lệ; cần ghi lý do khi từ chối (tối đa 1.000 ký tự).' });
  }
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ message: 'Mã hồ sơ không hợp lệ.' });
  const result = await reviewApplicationInDb(req.user, req.params.id, action, note, allowed);
  res.status(result.status).json(result.body);
}

export function postStaffApplicationAssign(_req, res) {
  res.status(403).json({ message: 'Không được phân hoặc đổi phòng trong xét duyệt. Hãy duyệt đúng phòng sinh viên đã đăng kí.' });
}
