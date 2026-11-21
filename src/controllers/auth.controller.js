import bcrypt from 'bcryptjs';
import { publicUser, passwordValid } from '../middlewares/auth.middleware.js';
import {
  findActiveAreaByCode,
  registerAccount,
  listPendingManagerRequests,
  reviewManagerRequest,
  authenticateUser,
  deleteSessionByHash,
  updateProfile,
  updateUserPassword,
  getDashboardData,
} from '../models/auth.model.js';

export async function register(req, res) {
  const { name, email, studentCode, password, role = 'student', area, registrationCode, gender, school } = req.body;
  if (role === 'student' && (typeof school !== 'string' || school.trim().length < 2 || school.trim().length > 100)) {
    return res.status(400).json({ message: 'Vui lòng nhập tên trường từ 2–100 ký tự.' });
  }
  if (!['male', 'female'].includes(gender)) {
    return res.status(400).json({ message: 'Vui lòng chọn giới tính Nam hoặc Nữ.' });
  }
  if (role === 'student' && registrationCode !== '456') {
    return res.status(400).json({ message: 'Mã đăng kí sinh viên không đúng.' });
  }
  if (role === 'manager') {
    if (typeof area !== 'string' || registrationCode !== '123') {
      return res.status(400).json({ message: 'Chọn khu hợp lệ và nhập đúng mã đăng kí quản lý.' });
    }
    const activeArea = await findActiveAreaByCode(area);
    if (!activeArea) {
      return res.status(400).json({ message: 'Khu đăng kí không tồn tại hoặc đã ngừng hoạt động.' });
    }
  }
  if (
    !['student', 'manager'].includes(role) ||
    typeof name !== 'string' ||
    name.trim().length < 2 ||
    name.trim().length > 100 ||
    typeof email !== 'string' ||
    email.length > 190 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    (role === 'student' && (typeof studentCode !== 'string' || !/^\d{5,15}$/.test(studentCode))) ||
    !passwordValid(password)
  ) {
    return res.status(400).json({
      message:
        'Kiểm tra vai trò, họ tên, email, MSSV sinh viên (5–15 chữ số) và mật khẩu (8–72 ký tự, có chữ hoa, chữ thường, số).',
    });
  }
  const result = await registerAccount({ name, email, studentCode, password, role, area, gender, school });
  res.status(result.status).json(result.body);
}

export async function getManagerRequests(req, res) {
  const requests = await listPendingManagerRequests();
  res.json({ requests });
}

export async function handleReviewManagerRequest(req, res) {
  const { action } = req.body;
  if (!/^\d+$/.test(req.params.id) || !['approve', 'reject'].includes(action)) {
    return res.status(400).json({ message: 'Chọn thao tác hợp lệ.' });
  }
  const result = await reviewManagerRequest(req.params.id, action, req.user.id);
  res.status(result.status).json(result.body);
}

export async function login(req, res) {
  const { email, password, remember } = req.body;
  if (typeof email !== 'string' || typeof password !== 'string' || password.length > 72) {
    return res.status(400).json({ message: 'Thông tin đăng nhập không hợp lệ.' });
  }
  const result = await authenticateUser(email, password, remember);
  if (result.status !== 200) {
    return res.status(result.status).json(result.body);
  }
  res.cookie('ktx_session', result.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: req.secure,
    path: '/',
    ...(remember ? { maxAge: result.seconds * 1000 } : {}),
  });
  res.json({ user: publicUser(result.user) });
}

export function getMe(req, res) {
  res.json({ user: publicUser(req.user) });
}

export async function logout(req, res) {
  await deleteSessionByHash(req.sessionHash);
  res.clearCookie('ktx_session', { path: '/' }).json({ message: 'Đã đăng xuất.' });
}

export async function patchMe(req, res) {
  const { name, phone, gender, school } = req.body;
  if (
    req.user.role === 'student' &&
    school !== undefined &&
    (typeof school !== 'string' || school.trim().length < 2 || school.trim().length > 100)
  ) {
    return res.status(400).json({ message: 'Tên trường cần từ 2–100 ký tự.' });
  }
  const schoolValue = req.user.role === 'student' && school !== undefined ? school.trim() : null;
  if (schoolValue && req.user.school && schoolValue !== req.user.school) {
    return res.status(400).json({ message: 'Trường đã được ghi nhận. Vui lòng liên hệ ban quản lý nếu cần sửa.' });
  }
  if (gender !== undefined && !['male', 'female'].includes(gender)) {
    return res.status(400).json({ message: 'Giới tính không hợp lệ.' });
  }
  if (gender !== undefined && req.user.gender && gender !== req.user.gender) {
    return res.status(400).json({ message: 'Giới tính đã được ghi nhận. Vui lòng liên hệ ban quản lý nếu cần sửa.' });
  }
  if (
    typeof name !== 'string' ||
    name.trim().length < 2 ||
    name.trim().length > 100 ||
    typeof phone !== 'string' ||
    !/^(|0\d{9})$/.test(phone)
  ) {
    return res.status(400).json({ message: 'Họ tên từ 2–100 ký tự. Số điện thoại gồm 10 chữ số, bắt đầu bằng 0.' });
  }
  const updated = await updateProfile(req.user.id, name, phone, gender, schoolValue);
  if (!updated) {
    return res.status(409).json({ message: 'Thông tin tài khoản đã thay đổi. Vui lòng tải lại trang.' });
  }
  res.json({ message: 'Đã lưu hồ sơ.' });
}

export async function patchMyPassword(req, res) {
  const { currentPassword, newPassword } = req.body;
  if (typeof currentPassword !== 'string' || !passwordValid(newPassword)) {
    return res.status(400).json({ message: 'Mật khẩu mới cần 8–72 ký tự, có chữ hoa, chữ thường và số.' });
  }
  if (!(await bcrypt.compare(currentPassword, req.user.password_hash))) {
    return res.status(400).json({ message: 'Mật khẩu hiện tại không đúng.' });
  }
  await updateUserPassword(req.user.id, newPassword);
  res.clearCookie('ktx_session', { path: '/' }).json({ message: 'Đã đổi mật khẩu. Vui lòng đăng nhập lại.' });
}

export async function getDashboard(req, res) {
  const data = await getDashboardData(req.user);
  res.json(data);
}
