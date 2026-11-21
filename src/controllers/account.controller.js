import bcrypt from 'bcryptjs';
import { passwordValid } from '../middlewares/auth.middleware.js';
import {
  listAccounts,
  runAccountTransaction,
  createAccountInTx,
  updateAccountInTx,
  updateAccountStatusInTx,
  resetAccountPasswordInTx,
  deleteAccountInTx,
} from '../models/account.model.js';

function validateAccountInput(b, role) {
  if (
    typeof b.name !== 'string' ||
    b.name.trim().length < 2 ||
    b.name.trim().length > 100 ||
    typeof b.email !== 'string' ||
    b.email.trim().length > 190 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email.trim()) ||
    typeof b.phone !== 'string' ||
    !/^(|0\d{9})$/.test(b.phone) ||
    !['male', 'female'].includes(b.gender)
  ) {
    return 'Kiểm tra họ tên (2–100 ký tự), email, giới tính và số điện thoại (10 chữ số bắt đầu bằng 0).';
  }
  if (
    role === 'student' &&
    (typeof b.studentCode !== 'string' ||
      !/^\d{5,15}$/.test(b.studentCode) ||
      typeof b.school !== 'string' ||
      b.school.trim().length < 2 ||
      b.school.trim().length > 100 ||
      typeof b.eligible !== 'boolean')
  ) {
    return 'Sinh viên cần MSSV 5–15 chữ số, trường 2–100 ký tự và điều kiện lưu trú hợp lệ.';
  }
  if (role === 'manager' && (typeof b.area !== 'string' || !b.area)) {
    return 'Chọn khu phụ trách cho quản lý.';
  }
  return null;
}

async function handleTransaction(req, res, callback) {
  if (req.params.id && !/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ message: 'Mã tài khoản không hợp lệ.' });
  }
  const result = await runAccountTransaction(req.user.id, req.params.id, callback);
  return res.status(result.status).json(result.body);
}

export async function getAccounts(req, res) {
  const page = Math.max(1, Math.min(100000, Number.parseInt(req.query.page, 10) || 1));
  const limit = 20;
  const where = ['u.deleted_at IS NULL'];
  const params = [];
  if (req.query.q) {
    where.push('(LOCATE(?,u.name)>0 OR LOCATE(?,u.email)>0 OR LOCATE(?,u.student_code)>0)');
    params.push(...Array(3).fill(String(req.query.q).slice(0, 190)));
  }
  if (req.query.role) {
    if (!['student', 'manager', 'admin'].includes(req.query.role)) {
      return res.status(400).json({ message: 'Vai trò không hợp lệ.' });
    }
    where.push('u.role=?');
    params.push(req.query.role);
  }
  if (req.query.active !== undefined && req.query.active !== '') {
    if (!['0', '1'].includes(req.query.active)) {
      return res.status(400).json({ message: 'Trạng thái không hợp lệ.' });
    }
    where.push('u.is_active=?');
    params.push(Number(req.query.active));
  }
  const data = await listAccounts({ page, limit, where, params });
  res.json(data);
}

export async function createAccount(req, res) {
  const b = req.body;
  const role = b.role;
  if (!['student', 'manager', 'admin'].includes(role) || !passwordValid(b.password)) {
    return res.status(400).json({ message: 'Chọn vai trò và mật khẩu 8–72 ký tự gồm chữ hoa, chữ thường, số.' });
  }
  const error = validateAccountInput(b, role);
  if (error) return res.status(400).json({ message: error });
  const passwordHash = await bcrypt.hash(b.password, 12);
  await handleTransaction(req, res, conn => createAccountInTx(conn, b, role, passwordHash));
}

export async function updateAccount(req, res) {
  await handleTransaction(req, res, (conn, u) => updateAccountInTx(conn, u, req.body, validateAccountInput));
}

export async function patchAccountStatus(req, res) {
  if (typeof req.body.active !== 'boolean') {
    return res.status(400).json({ message: 'Trạng thái không hợp lệ.' });
  }
  await handleTransaction(req, res, (conn, u, admins) =>
    updateAccountStatusInTx(conn, u, admins, req.user.id, req.body.active)
  );
}

export async function patchAccountPassword(req, res) {
  if (!passwordValid(req.body.password)) {
    return res.status(400).json({ message: 'Mật khẩu cần 8–72 ký tự gồm chữ hoa, chữ thường và số.' });
  }
  const passwordHash = await bcrypt.hash(req.body.password, 12);
  await handleTransaction(req, res, (conn, u) => resetAccountPasswordInTx(conn, u, req.user.id, passwordHash));
}

export async function deleteAccount(req, res) {
  await handleTransaction(req, res, (conn, u, admins) => deleteAccountInTx(conn, u, admins, req.user.id));
}
