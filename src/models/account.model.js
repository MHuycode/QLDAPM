import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';

export async function ensureAccountSchema() {
  for (const [name, type] of [
    ['is_active', 'BOOLEAN NOT NULL DEFAULT TRUE'],
    ['deleted_at', 'DATETIME NULL'],
  ]) {
    const [columns] = await pool.query(`SHOW COLUMNS FROM users LIKE '${name}'`);
    if (!columns.length) await pool.query(`ALTER TABLE users ADD COLUMN ${name} ${type}`);
  }
}

const fields = 'id,name,email,student_code,role,phone,area,gender,school,eligible,is_active,created_at';

export async function listAccounts({ page, limit, where, params }) {
  const filter = where.join(' AND ');
  const [count] = await pool.execute('SELECT COUNT(*) AS total FROM users u WHERE ' + filter, params);
  const [accounts] = await pool.execute(
    'SELECT ' +
      fields
        .split(',')
        .map(f => 'u.' + f)
        .join(',') +
      ' FROM users u WHERE ' +
      filter +
      ' ORDER BY u.created_at DESC,u.id DESC LIMIT ? OFFSET ?',
    [...params, limit, (page - 1) * limit]
  );
  return { accounts, page, total: Number(count[0].total), pageSize: limit };
}

export async function runAccountTransaction(actorId, targetId, callback) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Serialize administrator changes to preserve the last active administrator.
    const [admins] = await conn.query("SELECT id,is_active,deleted_at FROM users WHERE role='admin' ORDER BY id FOR UPDATE");
    if (!admins.some(a => a.id === actorId && a.is_active && !a.deleted_at)) {
      await conn.rollback();
      return { status: 403, body: { message: 'Tài khoản không còn quyền quản trị.' } };
    }
    let target = null;
    if (targetId) {
      const [rows] = await conn.execute('SELECT * FROM users WHERE id=? FOR UPDATE', [targetId]);
      target = rows[0];
      if (!target || target.deleted_at) {
        await conn.rollback();
        return { status: 404, body: { message: 'Tài khoản không tồn tại.' } };
      }
    }
    if (target?.role === 'admin') {
      await conn.rollback();
      return {
        status: 403,
        body: {
          message: 'Không được thao tác tài khoản admin tại đây. Hãy dùng Hồ sơ cá nhân hoặc Đổi mật khẩu cho tài khoản của bạn.',
        },
      };
    }
    const result = await callback(conn, target, admins);
    if (result.error) {
      await conn.rollback();
      return { status: result.code || 409, body: { message: result.error } };
    }
    await conn.commit();
    return { status: result.created ? 201 : 200, body: result };
  } catch (e) {
    await conn.rollback();
    if (e.code === 'ER_DUP_ENTRY') {
      return { status: 409, body: { message: 'Email hoặc MSSV đã được sử dụng.' } };
    }
    if (['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(e.code)) {
      return { status: 409, body: { message: 'Dữ liệu vừa thay đổi. Vui lòng tải lại và thử lại.' } };
    }
    throw e;
  } finally {
    conn.release();
  }
}

async function validArea(conn, area) {
  const [rows] = await conn.execute('SELECT code FROM areas WHERE code=? AND active=1', [area]);
  return rows.length > 0;
}

export async function createAccountInTx(conn, b, role, passwordHash) {
  if (role === 'manager' && !(await validArea(conn, b.area))) {
    return { error: 'Khu phụ trách không tồn tại hoặc đã ngừng hoạt động.', code: 400 };
  }
  const email = b.email.trim().toLowerCase();
  const [pending] = await conn.execute("SELECT id FROM manager_requests WHERE email=? AND status='pending'", [email]);
  if (pending.length) {
    return { error: 'Email đang có yêu cầu đăng kí quản lý. Hãy xử lý ở mục Duyệt quản lý.' };
  }
  const [r] = await conn.execute(
    'INSERT INTO users(name,email,student_code,password_hash,role,phone,area,gender,school,eligible) VALUES(?,?,?,?,?,?,?,?,?,?)',
    [
      b.name.trim(),
      email,
      role === 'student' ? b.studentCode : null,
      passwordHash,
      role,
      b.phone,
      role === 'manager' ? b.area : null,
      b.gender,
      role === 'student' ? b.school.trim() : null,
      role === 'student' ? b.eligible : true,
    ]
  );
  return { created: true, id: r.insertId, message: 'Đã tạo tài khoản.' };
}

export async function updateAccountInTx(conn, u, b, validateFn) {
  if (b.role !== undefined && b.role !== u.role) {
    return { error: 'Không thể đổi vai trò của tài khoản đã tạo.', code: 400 };
  }
  const error = validateFn(b, u.role);
  if (error) return { error, code: 400 };
  if (u.role === 'manager' && b.area !== u.area && !(await validArea(conn, b.area))) {
    return { error: 'Khu phụ trách không tồn tại hoặc đã ngừng hoạt động.', code: 400 };
  }
  if (u.role === 'student' && b.gender !== u.gender) {
    const [beds] = await conn.execute('SELECT id FROM beds WHERE student_id=?', [u.id]);
    const [active] = await conn.execute(
      "SELECT id FROM housing_applications WHERE student_id=? AND status IN ('pending','waitlisted','approved')",
      [u.id]
    );
    if (beds.length || active.length) {
      return { error: 'Sinh viên đang có chỗ hoặc hồ sơ đang xử lý. Hãy kết thúc hồ sơ trước khi đổi giới tính.' };
    }
  }
  const email = b.email.trim().toLowerCase();
  if (email !== u.email) {
    const [pending] = await conn.execute("SELECT id FROM manager_requests WHERE email=? AND status='pending'", [email]);
    if (pending.length) return { error: 'Email đang được dùng trong yêu cầu đăng kí quản lý.' };
  }
  await conn.execute(
    'UPDATE users SET name=?,email=?,phone=?,gender=?,student_code=?,school=?,eligible=?,area=? WHERE id=?',
    [
      b.name.trim(),
      email,
      b.phone,
      b.gender,
      u.role === 'student' ? b.studentCode : null,
      u.role === 'student' ? b.school.trim() : null,
      u.role === 'student' ? b.eligible : true,
      u.role === 'manager' ? b.area : null,
      u.id,
    ]
  );
  return { message: 'Đã cập nhật tài khoản.' };
}

export async function updateAccountStatusInTx(conn, u, admins, actorId, active) {
  if (u.id === actorId && !active) return { error: 'Bạn không thể khóa tài khoản đang đăng nhập.' };
  if (u.role === 'admin' && u.is_active && !active && admins.filter(a => a.is_active && !a.deleted_at).length <= 1) {
    return { error: 'Phải giữ ít nhất một admin đang hoạt động.' };
  }
  await conn.execute('UPDATE users SET is_active=? WHERE id=?', [active, u.id]);
  if (!active) await conn.execute('DELETE FROM sessions WHERE user_id=?', [u.id]);
  return { message: active ? 'Đã mở khóa tài khoản.' : 'Đã khóa tài khoản và đăng xuất các phiên hiện tại.' };
}

export async function resetAccountPasswordInTx(conn, u, actorId, passwordHash) {
  if (u.id === actorId) return { error: 'Hãy dùng mục Đổi mật khẩu để đổi mật khẩu của bạn.' };
  await conn.execute('UPDATE users SET password_hash=? WHERE id=?', [passwordHash, u.id]);
  await conn.execute('DELETE FROM sessions WHERE user_id=?', [u.id]);
  return { message: 'Đã đặt lại mật khẩu và đăng xuất các phiên của tài khoản.' };
}

export async function deleteAccountInTx(conn, u, admins, actorId) {
  if (u.id === actorId) return { error: 'Bạn không thể xóa tài khoản đang đăng nhập.' };
  if (u.role === 'admin' && u.is_active && admins.filter(a => a.is_active && !a.deleted_at).length <= 1) {
    return { error: 'Phải giữ ít nhất một admin đang hoạt động.' };
  }
  const [beds] = await conn.execute('SELECT id FROM beds WHERE student_id=?', [u.id]);
  const [stays] = await conn.execute("SELECT id FROM residence_stays WHERE student_id=? AND status IN ('reserved','active')", [u.id]);
  const [apps] = await conn.execute(
    "SELECT id FROM housing_applications WHERE student_id=? AND status IN ('pending','waitlisted','approved')",
    [u.id]
  );
  if (beds.length || stays.length || apps.length) {
    return {
      error:
        'Tài khoản đang giữ chỗ, lưu trú hoặc có hồ sơ chờ xử lý. Hãy kết thúc/rút hồ sơ và hoàn tất trả phòng trước khi xóa; bạn có thể khóa tài khoản.',
    };
  }
  // Remove access and hide the account while retaining historical ownership and receiver names.
  await conn.execute('UPDATE users SET deleted_at=NOW(),is_active=0 WHERE id=?', [u.id]);
  await conn.execute('DELETE FROM sessions WHERE user_id=?', [u.id]);
  return { message: 'Đã xóa tài khoản khỏi danh sách và thu hồi quyền đăng nhập. Lịch sử nghiệp vụ được giữ lại.' };
}
