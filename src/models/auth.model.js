import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { pool } from '../config/db.js';
import { hash } from '../middlewares/auth.middleware.js';

export async function findActiveAreaByCode(area) {
  const [areas] = await pool.execute('SELECT code FROM areas WHERE code=? AND active=1', [area]);
  return areas[0] || null;
}

export async function registerAccount({ name, email, studentCode, password, role, area, gender, school }) {
  const normalizedEmail = email.trim().toLowerCase();
  const conn = await pool.getConnection();
  const lock = 'register:' + hash(normalizedEmail).slice(0, 50);
  let locked = false;
  try {
    const [locks] = await conn.execute('SELECT GET_LOCK(?,10) AS acquired', [lock]);
    locked = locks[0].acquired === 1;
    if (!locked) return { status: 409, body: { message: 'Yêu cầu đang được xử lý. Vui lòng thử lại.' } };

    const [existing] = await conn.execute(
      'SELECT id FROM users WHERE email=? UNION ALL SELECT id FROM manager_requests WHERE email=?',
      [normalizedEmail, normalizedEmail]
    );
    if (existing.length) {
      return { status: 409, body: { message: 'Email đã có tài khoản hoặc đã gửi yêu cầu đăng kí quản lý.' } };
    }

    const passwordHash = await bcrypt.hash(password, 12);
    if (role === 'manager') {
      await conn.execute(
        'INSERT INTO manager_requests(name,email,password_hash,area,gender) VALUES(?,?,?,?,?)',
        [name.trim(), normalizedEmail, passwordHash, area, gender]
      );
      return {
        status: 202,
        body: { message: 'Đã gửi yêu cầu đăng kí quản lý. Tài khoản chỉ được tạo sau khi admin duyệt.', pending: true },
      };
    }

    await conn.execute(
      'INSERT INTO users(name,email,student_code,password_hash,role,gender,school) VALUES(?,?,?,?,?,?,?)',
      [name.trim(), normalizedEmail, studentCode, passwordHash, 'student', gender, school.trim()]
    );
    return { status: 201, body: { message: 'Đăng kí thành công. Bạn có thể đăng nhập.' } };
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') {
      return { status: 409, body: { message: 'Email hoặc mã số sinh viên đã được đăng kí.' } };
    }
    throw e;
  } finally {
    try {
      if (locked) await conn.execute('SELECT RELEASE_LOCK(?)', [lock]);
    } finally {
      conn.release();
    }
  }
}

export async function listPendingManagerRequests() {
  const [requests] = await pool.query(
    "SELECT id,name,email,status,area,gender,created_at,reviewed_at FROM manager_requests WHERE status='pending' ORDER BY created_at DESC,id DESC"
  );
  return requests;
}

export async function reviewManagerRequest(id, action, reviewerId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute('SELECT * FROM manager_requests WHERE id=? FOR UPDATE', [id]);
    const request = rows[0];
    if (!request || request.status !== 'pending') {
      await conn.rollback();
      return { status: 409, body: { message: 'Yêu cầu không tồn tại hoặc đã được xử lý.' } };
    }
    if (action === 'approve') {
      const [areas] = await conn.execute('SELECT code FROM areas WHERE code=? AND active=1 FOR UPDATE', [request.area]);
      if (!areas.length) {
        await conn.rollback();
        return { status: 409, body: { message: 'Khu đăng kí không tồn tại hoặc đã ngừng hoạt động.' } };
      }
      await conn.execute(
        "INSERT INTO users(name,email,password_hash,role,area,gender) VALUES(?,?,?,'manager',?,?)",
        [request.name, request.email, request.password_hash, request.area, request.gender]
      );
    }
    await conn.execute(
      'UPDATE manager_requests SET status=?,reviewed_by=?,reviewed_at=NOW(),password_hash=NULL WHERE id=?',
      [action === 'approve' ? 'approved' : 'rejected', reviewerId, request.id]
    );
    await conn.commit();
    return {
      status: 200,
      body: {
        message:
          action === 'approve'
            ? 'Đã duyệt và tạo tài khoản quản lý.'
            : 'Đã từ chối yêu cầu. Tài khoản không được tạo.',
      },
    };
  } catch (e) {
    await conn.rollback();
    if (e.code === 'ER_DUP_ENTRY') {
      return { status: 409, body: { message: 'Email đã được sử dụng. Không thể tạo tài khoản.' } };
    }
    throw e;
  } finally {
    conn.release();
  }
}

export async function authenticateUser(email, password, remember) {
  const [rows] = await pool.execute('SELECT * FROM users WHERE email=?', [email.trim().toLowerCase()]);
  if (!rows[0] || !(await bcrypt.compare(password, rows[0].password_hash))) {
    return { status: 401, body: { message: 'Email hoặc mật khẩu không đúng.' } };
  }
  if (!rows[0].is_active || rows[0].deleted_at) {
    return { status: 403, body: { message: 'Tài khoản đã bị khóa hoặc xóa. Vui lòng liên hệ quản trị viên.' } };
  }
  const token = randomBytes(32).toString('hex');
  const seconds = remember ? 604800 : 28800;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [current] = await conn.execute('SELECT * FROM users WHERE id=? FOR UPDATE', [rows[0].id]);
    const u = current[0];
    if (!u || !u.is_active || u.deleted_at || u.password_hash !== rows[0].password_hash) {
      await conn.rollback();
      return { status: 403, body: { message: 'Tài khoản hoặc mật khẩu vừa thay đổi. Vui lòng đăng nhập lại.' } };
    }
    await conn.execute('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)', [
      hash(token),
      u.id,
      new Date(Date.now() + seconds * 1000),
    ]);
    await conn.commit();
    return { status: 200, user: u, token, seconds };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

export async function deleteSessionByHash(sessionHash) {
  await pool.execute('DELETE FROM sessions WHERE token_hash=?', [sessionHash]);
}

export async function updateProfile(userId, name, phone, gender, schoolValue) {
  const [result] = await pool.execute(
    'UPDATE users SET name=?,phone=?,gender=COALESCE(gender,?),school=COALESCE(school,?) WHERE id=? AND (gender IS NULL OR ? IS NULL OR gender=?) AND (school IS NULL OR ? IS NULL OR school=?)',
    [name.trim(), phone, gender ?? null, schoolValue, userId, gender ?? null, gender ?? null, schoolValue, schoolValue]
  );
  return result.affectedRows > 0;
}

export async function updateUserPassword(userId, newPassword) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('UPDATE users SET password_hash=? WHERE id=?', [await bcrypt.hash(newPassword, 12), userId]);
    await conn.execute('DELETE FROM sessions WHERE user_id=?', [userId]);
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

export async function getDashboardData(user) {
  const data = { role: user.role, area: user.area, stats: null };
  if (user.role === 'admin') {
    const [rows] = await pool.query('SELECT role,COUNT(*) AS total FROM users WHERE deleted_at IS NULL GROUP BY role');
    data.stats = Object.fromEntries(rows.map(r => [r.role, r.total]));
  }
  if (user.role === 'student') {
    const [applications] = await pool.execute(
      'SELECT id,status,room_code FROM housing_applications WHERE student_id=? ORDER BY created_at DESC,id DESC LIMIT 1',
      [user.id]
    );
    const [beds] = await pool.execute(
      "SELECT id FROM residence_stays WHERE student_id=? AND status IN ('reserved','active')",
      [user.id]
    );
    data.residence = { assigned: beds.length > 0, latest: applications[0] || null };
    const [stays] = await pool.execute(
      "SELECT id,status,room_code,position,DATE_FORMAT(end_date,'%Y-%m-%d') AS end_date FROM residence_stays WHERE student_id=? ORDER BY id DESC LIMIT 1",
      [user.id]
    );
    data.residence.stay = stays[0] || null;
  }
  if (['admin', 'manager'].includes(user.role)) {
    const [rows] = await pool.execute(
      `SELECT COUNT(DISTINCT r.id) AS rooms,COUNT(b.id) AS capacity,COUNT(b.student_id) AS occupied,COALESCE(SUM(CASE WHEN b.id IS NOT NULL AND b.student_id IS NULL AND r.status='available' AND a.active=1 THEN 1 ELSE 0 END),0) AS available FROM rooms r JOIN areas a ON a.code=r.area_code LEFT JOIN beds b ON b.room_id=r.id ${user.role === 'manager' ? 'WHERE r.area_code=?' : ''}`,
      user.role === 'manager' ? [user.area] : []
    );
    data.housing = rows[0];
    const [reviews] = await pool.execute(
      `SELECT COALESCE(SUM(status='pending'),0) AS pending,COALESCE(SUM(status='waitlisted'),0) AS waitlisted,COALESCE(SUM(status='approved' AND assigned_bed_id IS NULL),0) AS awaiting_assignment FROM housing_applications ${user.role === 'manager' ? 'WHERE area_code=?' : ''}`,
      user.role === 'manager' ? [user.area] : []
    );
    data.reviewSummary = reviews[0];
  }
  return data;
}
