import { pool } from '../config/db.js';

export async function ensureRequestVisibilitySchema() {
  for (const [table, column, target] of [
    ['application_hidden', 'application_id', 'housing_applications'],
    ['support_hidden', 'ticket_id', 'support_tickets'],
    ['stay_request_hidden', 'request_id', 'stay_requests'],
    ['stay_hidden', 'stay_id', 'residence_stays'],
  ]) {
    await pool.query(`CREATE TABLE IF NOT EXISTS ${table} (
 ${column} INT UNSIGNED NOT NULL,user_id INT UNSIGNED NOT NULL,hidden_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(${column},user_id),FOREIGN KEY(${column}) REFERENCES ${target}(id) ON DELETE CASCADE,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
 )`);
  }
}

export async function hideListEntryInDb(user, id, type) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute(`SELECT * FROM ${type.target} WHERE id=? FOR UPDATE`, [id]);
    const r = rows[0];
    const canRead =
      r &&
      (user.role === 'admin' ||
        (user.role === 'manager' && user.area === r.area_code) ||
        (user.role === 'student' && user.id === r.student_id));
    if (!canRead) {
      await conn.rollback();
      return { status: 404, body: { message: 'Không tìm thấy yêu cầu trong phạm vi của bạn.' } };
    }
    if (!type.done.includes(r.status)) {
      await conn.rollback();
      return {
        status: 409,
        body: { message: 'Chỉ được xóa khỏi danh sách các yêu cầu đã kết thúc, từ chối hoặc rút/hủy.' },
      };
    }
    await conn.execute(`INSERT IGNORE INTO ${type.hidden}(${type.key},user_id) VALUES(?,?)`, [r.id, user.id]);
    await conn.commit();
    return {
      status: 200,
      body: { message: 'Đã xóa khỏi danh sách của bạn. Lịch sử vẫn được lưu trong hệ thống.' },
    };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}
