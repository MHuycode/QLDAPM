import { createHash } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { pool } from '../config/db.js';

export const hash = t => createHash('sha256').update(t).digest('hex');

export const publicUser = u => ({
  id: u.id,
  name: u.name,
  email: u.email,
  studentCode: u.student_code,
  role: u.role,
  phone: u.phone,
  area: u.area,
  gender: u.gender,
  school: u.school,
});

export const passwordValid = p =>
  typeof p === 'string' &&
  p.length >= 8 &&
  p.length <= 72 &&
  /[a-z]/.test(p) &&
  /[A-Z]/.test(p) &&
  /\d/.test(p);

export const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Quá nhiều yêu cầu. Vui lòng thử lại sau 15 phút.' },
});

export async function auth(req, res, next) {
  const token = req.headers.cookie
    ?.split(';')
    .map(x => x.trim())
    .find(x => x.startsWith('ktx_session='))
    ?.slice(12);
  if (!token) return res.status(401).json({ message: 'Vui lòng đăng nhập.' });
  const [rows] = await pool.execute(
    'SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>NOW() AND u.is_active=1 AND u.deleted_at IS NULL',
    [hash(token)]
  );
  if (!rows[0]) return res.status(401).json({ message: 'Phiên đăng nhập đã hết hạn.' });
  req.user = rows[0];
  req.sessionHash = hash(token);
  next();
}

export function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Chỉ admin được thực hiện chức năng này.' });
  }
  next();
}
