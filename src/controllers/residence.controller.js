import {
  listStaffStays,
  listStudentStays,
  listStudentStayHistory,
  getStayOptions,
  checkinStayInDb,
} from '../models/residence.model.js';

export const staffResidenceGuard = (req, res, next) => {
  if (!['admin', 'manager'].includes(req.user.role)) {
    return res.status(403).json({ message: 'Chỉ quản lý hoặc admin được xử lý lưu trú.' });
  }
  next();
};

const allowed = (user, stay) => user.role === 'admin' || user.area === stay.area_code;

export async function getStaffStays(req, res) {
  const where = ['NOT EXISTS (SELECT 1 FROM stay_hidden hidden WHERE hidden.stay_id=s.id AND hidden.user_id=?)'];
  const params = [req.user.id];
  if (req.user.role === 'manager') {
    where.push('s.area_code=?');
    params.push(req.user.area);
  }
  if (req.query.status) {
    where.push('s.status=?');
    params.push(String(req.query.status));
  }
  if (req.query.q) {
    where.push('(LOCATE(?,u.name)>0 OR LOCATE(?,u.student_code)>0 OR LOCATE(?,s.room_code)>0)');
    params.push(...Array(3).fill(String(req.query.q).slice(0, 100)));
  }
  const data = await listStaffStays(where, params);
  res.json(data);
}

export async function getStudentStays(req, res) {
  if (req.user.role !== 'student') {
    return res.status(403).json({ message: 'Chỉ sinh viên được xem phòng của mình.' });
  }
  const data = await listStudentStays(req.user.id);
  res.json(data);
}

export async function getStudentStayHistory(req, res) {
  if (req.user.role !== 'student') {
    return res.status(403).json({ message: 'Chỉ sinh viên được xem lịch sử lưu trú của mình.' });
  }
  res.json(await listStudentStayHistory(req.user.id));
}


export async function getStaffStayOptions(req, res) {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ message: 'Mã lưu trú không hợp lệ.' });
  const data = await getStayOptions(req.params.id);
  if (!data) return res.status(404).json({ message: 'Hồ sơ lưu trú không tồn tại.' });
  if (!allowed(req.user, data.stay)) return res.status(403).json({ message: 'Sinh viên không thuộc khu phụ trách.' });
  res.json(data);
}

export async function postStaffStayAction(req, res) {
  const { action, note = '' } = req.body;
  if (['transfer', 'renew', 'checkout'].includes(action)) {
    return res.status(403).json({ message: 'Chuyển, gia hạn và trả phòng phải do sinh viên gửi yêu cầu; quản lý chỉ được xét duyệt.' });
  }
  if (!/^\d+$/.test(req.params.id) || action !== 'checkin' || typeof note !== 'string' || note.length > 1000) {
    return res.status(400).json({ message: 'Thao tác nhận phòng không hợp lệ; ghi chú tối đa 1.000 ký tự.' });
  }
  const result = await checkinStayInDb(req.user, req.params.id, action, note, allowed);
  res.status(result.status).json(result.body);
}
