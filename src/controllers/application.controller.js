import {
  localDate,
  listStudentAvailableRooms,
  getStudentApplicationsData,
  createApplicationInDb,
  cancelApplicationInDb,
} from '../models/application.model.js';

export const studentApplicationGuard = (req, res, next) => {
  if (req.user.role !== 'student') {
    return res.status(403).json({ message: 'Chức năng đăng kí chỗ ở chỉ dành cho sinh viên.' });
  }
  next();
};

export async function getStudentRooms(req, res) {
  const params = [];
  const where = ['a.active=1', "r.status='available'"];
  if (req.query.area) {
    where.push('r.area_code=?');
    params.push(String(req.query.area));
  }
  if (req.query.gender) {
    where.push('r.gender=?');
    params.push(String(req.query.gender));
  }
  if (req.query.q) {
    where.push('LOCATE(?,r.code)>0');
    params.push(String(req.query.q).slice(0, 100));
  }
  const rooms = await listStudentAvailableRooms(where, params);
  res.json({ rooms });
}

export async function getStudentApplications(req, res) {
  const data = await getStudentApplicationsData(req.user);
  res.json(data);
}

export async function postStudentApplication(req, res) {
  const { roomId, phone, arrivalDate, durationMonths, notes = '' } = req.body;
  const date =
    typeof arrivalDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(arrivalDate)
      ? new Date(arrivalDate + 'T00:00:00Z')
      : new Date(NaN);
  if (
    !Number.isInteger(roomId) ||
    roomId < 1 ||
    typeof phone !== 'string' ||
    !/^0\d{9}$/.test(phone) ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== arrivalDate ||
    arrivalDate < localDate() ||
    !Number.isInteger(durationMonths) ||
    durationMonths < 1 ||
    durationMonths > 12 ||
    typeof notes !== 'string' ||
    notes.length > 1000
  ) {
    return res.status(400).json({
      message: 'Kiểm tra phòng, điện thoại (10 số), ngày nhận dự kiến từ hôm nay, thời gian 1–12 tháng và ghi chú tối đa 1.000 ký tự.',
    });
  }
  const result = await createApplicationInDb(req.user.id, { roomId, phone, arrivalDate, durationMonths, notes });
  res.status(result.status).json(result.body);
}

export async function cancelStudentApplication(req, res) {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ message: 'Mã hồ sơ không hợp lệ.' });
  const result = await cancelApplicationInDb(req.user.id, req.params.id);
  res.status(result.status).json(result.body);
}
