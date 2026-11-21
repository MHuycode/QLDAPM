import {
  listPublicAreas,
  listStaffAreas,
  createArea,
  updateArea,
  listRooms,
  findRoomById,
  listRoomStudents,
  saveRoomInDb,
  deleteRoomInDb,
} from '../models/housing.model.js';

export const staffHousingGuard = (req, res, next) => {
  if (!['admin', 'manager'].includes(req.user.role)) {
    return res.status(403).json({ message: 'Bạn không có quyền quản lý khu và phòng.' });
  }
  next();
};

const canAccess = (user, area) => user.role === 'admin' || (user.role === 'manager' && user.area === area);

const validArea = b =>
  typeof b.code === 'string' &&
  b.code.trim().length > 0 &&
  /^[\p{L}\p{N} _-]{1,30}$/u.test(b.code) &&
  typeof b.name === 'string' &&
  b.name.trim().length >= 2 &&
  b.name.trim().length <= 100 &&
  typeof b.address === 'string' &&
  b.address.length <= 255 &&
  typeof b.active === 'boolean';

const validRoom = b =>
  typeof b.areaCode === 'string' &&
  typeof b.code === 'string' &&
  /^[\p{L}\p{N}_-]{1,30}$/u.test(b.code) &&
  ['male', 'female'].includes(b.gender) &&
  typeof b.roomType === 'string' &&
  b.roomType.trim().length >= 2 &&
  b.roomType.trim().length <= 80 &&
  Number.isInteger(b.capacity) &&
  b.capacity >= 1 &&
  b.capacity <= 50 &&
  ['available', 'maintenance', 'closed'].includes(b.status);

export async function getPublicAreas(req, res) {
  const areas = await listPublicAreas();
  res.json({ areas });
}

export async function getAreas(req, res) {
  const areas = await listStaffAreas(req.user);
  res.json({ areas });
}

export async function postArea(req, res) {
  if (!validArea(req.body)) {
    return res.status(400).json({
      message: 'Mã khu tối đa 30 ký tự (chữ, số, khoảng trắng, _ hoặc -); tên 2–100 ký tự; địa chỉ tối đa 255 ký tự.',
    });
  }
  try {
    await createArea(req.body);
    res.status(201).json({ message: 'Đã tạo khu ký túc xá.' });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'Mã khu đã tồn tại.' });
    throw e;
  }
}

export async function patchArea(req, res) {
  const data = { ...req.body, code: req.params.code };
  if (!validArea(data)) return res.status(400).json({ message: 'Thông tin khu không hợp lệ.' });
  const result = await updateArea(data);
  res.status(result.status).json(result.body);
}

export async function getRooms(req, res) {
  const where = [];
  const params = [];
  if (req.user.role === 'manager') {
    where.push('r.area_code=?');
    params.push(req.user.area);
  }
  if (req.query.area) {
    where.push('r.area_code=?');
    params.push(String(req.query.area));
  }
  if (req.query.q) {
    where.push('LOCATE(?,r.code)>0');
    params.push(String(req.query.q).slice(0, 100));
  }
  for (const [key, col] of [
    ['gender', 'r.gender'],
    ['status', 'r.status'],
  ]) {
    if (req.query[key]) {
      where.push(col + '=?');
      params.push(String(req.query[key]));
    }
  }
  const rooms = await listRooms(where, params);
  res.json({ rooms });
}

export async function getRoomStudents(req, res) {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ message: 'Mã định danh phòng không hợp lệ.' });
  const room = await findRoomById(req.params.id);
  if (!room) return res.status(404).json({ message: 'Phòng không tồn tại.' });
  if (!canAccess(req.user, room.area_code)) {
    return res.status(403).json({ message: 'Bạn chỉ được xem sinh viên trong khu phụ trách.' });
  }
  const students = await listRoomStudents(room.id);
  res.json({ room, students });
}

export async function saveRoom(req, res) {
  const b = req.body;
  if (!validRoom(b)) {
    return res.status(400).json({
      message: 'Kiểm tra mã phòng (1–30 chữ/số/_/-), khu, giới tính, loại phòng (2–80 ký tự), sức chứa (1–50) và trạng thái.',
    });
  }
  if (!canAccess(req.user, b.areaCode)) {
    return res.status(403).json({ message: 'Bạn chỉ được quản lý phòng trong khu phụ trách.' });
  }
  const id = req.params.id;
  if (id && !/^\d+$/.test(id)) return res.status(400).json({ message: 'Mã định danh phòng không hợp lệ.' });
  const result = await saveRoomInDb(req.user, id, b, canAccess);
  res.status(result.status).json(result.body);
}

export async function deleteRoom(req, res) {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ message: 'Mã định danh phòng không hợp lệ.' });
  const result = await deleteRoomInDb(req.user, req.params.id, canAccess);
  res.status(result.status).json(result.body);
}
