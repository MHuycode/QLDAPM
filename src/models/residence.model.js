import { pool } from '../config/db.js';
import { localDate } from './application.model.js';

export function addMonths(day, months) {
  const [y, m, d] = day.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

export async function ensureResidenceSchema() {
  const [columns] = await pool.query("SHOW COLUMNS FROM housing_applications LIKE 'status'");
  if (!columns[0].Type.includes('completed')) {
    await pool.query(
      "ALTER TABLE housing_applications MODIFY status ENUM('pending','waitlisted','approved','rejected','cancelled','completed') NOT NULL DEFAULT 'pending'"
    );
  }
  await pool.query(`CREATE TABLE IF NOT EXISTS residence_stays (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,application_id INT UNSIGNED NOT NULL UNIQUE,student_id INT UNSIGNED NOT NULL,
 bed_id INT UNSIGNED NULL,area_code VARCHAR(30) NOT NULL,room_code VARCHAR(30) NOT NULL,position INT UNSIGNED NOT NULL,room_type VARCHAR(80) NOT NULL,
 status ENUM('reserved','active','ended') NOT NULL DEFAULT 'reserved',start_date DATE NOT NULL,end_date DATE NOT NULL,
 checked_in_at DATETIME NULL,checked_out_at DATETIME NULL,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 active_student INT UNSIGNED GENERATED ALWAYS AS (CASE WHEN status IN ('reserved','active') THEN student_id ELSE NULL END) STORED,
 UNIQUE KEY one_active_stay(active_student),FOREIGN KEY(application_id) REFERENCES housing_applications(id) ON DELETE CASCADE,
 FOREIGN KEY(student_id) REFERENCES users(id) ON DELETE CASCADE,FOREIGN KEY(bed_id) REFERENCES beds(id) ON DELETE SET NULL
 )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS residence_events (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,stay_id INT UNSIGNED NOT NULL,actor_id INT UNSIGNED NULL,
 action VARCHAR(20) NOT NULL,note VARCHAR(1000) NOT NULL DEFAULT '',details VARCHAR(500) NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(stay_id) REFERENCES residence_stays(id) ON DELETE CASCADE,
 FOREIGN KEY(actor_id) REFERENCES users(id) ON DELETE SET NULL
 )`);
  // Import existing allocations without changing beds, applications, or dates on later runs.
  await pool.query(`INSERT IGNORE INTO residence_stays(application_id,student_id,bed_id,area_code,room_code,position,room_type,start_date,end_date)
 SELECT h.id,h.student_id,b.id,r.area_code,r.code,b.position,r.room_type,h.arrival_date,DATE_ADD(h.arrival_date,INTERVAL h.duration_months MONTH)
 FROM housing_applications h JOIN beds b ON b.id=h.assigned_bed_id AND b.student_id=h.student_id JOIN rooms r ON r.id=b.room_id WHERE h.status='approved'`);
}

export async function createStay(conn, h, room, bed) {
  const [r] = await conn.execute(
    'INSERT INTO residence_stays(application_id,student_id,bed_id,area_code,room_code,position,room_type,start_date,end_date) SELECT id,student_id,?,?,?,?,?,arrival_date,DATE_ADD(arrival_date,INTERVAL duration_months MONTH) FROM housing_applications WHERE id=?',
    [bed.id, room.area_code, room.code, bed.position, room.room_type, h.id]
  );
  return r.insertId;
}

const selectStay = `SELECT s.*,DATE_FORMAT(s.start_date,'%Y-%m-%d') AS start_date,DATE_FORMAT(s.end_date,'%Y-%m-%d') AS end_date,u.name AS student_name,u.student_code,u.email,u.gender,u.eligible,h.phone FROM residence_stays s JOIN users u ON u.id=s.student_id JOIN housing_applications h ON h.id=s.application_id`;

export async function listStaffStays(where, params) {
  const [stays] = await pool.execute(
    selectStay + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY s.created_at DESC,s.id DESC',
    params
  );
  return { stays, today: localDate() };
}

export async function listStudentStays(studentId) {
  const [stays] = await pool.execute(
    selectStay +
      ' WHERE s.student_id=? AND NOT EXISTS (SELECT 1 FROM stay_hidden hidden WHERE hidden.stay_id=s.id AND hidden.user_id=?) ORDER BY s.created_at DESC,s.id DESC',
    [studentId, studentId]
  );
  const [events] = await pool.execute(
    'SELECT e.*,u.name AS actor_name FROM residence_events e JOIN residence_stays s ON s.id=e.stay_id LEFT JOIN users u ON u.id=e.actor_id WHERE s.student_id=? AND NOT EXISTS (SELECT 1 FROM stay_hidden hidden WHERE hidden.stay_id=s.id AND hidden.user_id=?) ORDER BY e.id DESC',
    [studentId, studentId]
  );
  return { stays, events, today: localDate() };
}

export async function listStudentStayHistory(studentId, area = null) {
  const scope = area === null ? '' : ' AND s.area_code=?';
  const params = area === null ? [studentId] : [studentId, area];
  const [stays] = await pool.execute(
    `SELECT s.id,s.area_code,s.room_code,s.room_type,s.status,
      DATE_FORMAT(s.start_date,'%Y-%m-%d') AS start_date,
      DATE_FORMAT(s.end_date,'%Y-%m-%d') AS end_date,
      s.checked_in_at,s.checked_out_at,s.created_at
      FROM residence_stays s WHERE s.student_id=?${scope} ORDER BY s.created_at DESC,s.id DESC`,
    params
  );
  // Hidden list entries remain part of the student's permanent residence history.
  const [events] = await pool.execute(
    `SELECT e.id,e.stay_id,e.action,e.note,e.details,e.created_at,u.name AS actor_name
      FROM residence_events e JOIN residence_stays s ON s.id=e.stay_id
      LEFT JOIN users u ON u.id=e.actor_id WHERE s.student_id=?${scope}
      ORDER BY e.created_at DESC,e.id DESC`,
    params
  );
  return { stays, events };
}


export async function getStayOptions(stayId) {
  const [rows] = await pool.execute(selectStay + ' WHERE s.id=?', [stayId]);
  const s = rows[0];
  if (!s) return null;
  const [events] = await pool.execute(
    'SELECT e.*,u.name AS actor_name FROM residence_events e LEFT JOIN users u ON u.id=e.actor_id WHERE e.stay_id=? ORDER BY e.id DESC',
    [s.id]
  );
  return { stay: s, events };
}

export async function checkinStayInDb(user, stayId, action, note, allowed) {
  const conn = await pool.getConnection();
  try {
    const [lookup] = await conn.execute('SELECT student_id,area_code FROM residence_stays WHERE id=?', [stayId]);
    if (!lookup.length) return { status: 404, body: { message: 'Hồ sơ lưu trú không tồn tại.' } };
    if (!allowed(user, lookup[0])) return { status: 403, body: { message: 'Sinh viên không thuộc khu phụ trách.' } };
    await conn.beginTransaction();
    const [users] = await conn.execute('SELECT * FROM users WHERE id=? FOR UPDATE', [lookup[0].student_id]);
    const student = users[0];
    const [rows] = await conn.execute(
      "SELECT s.*,DATE_FORMAT(start_date,'%Y-%m-%d') AS start_date,DATE_FORMAT(end_date,'%Y-%m-%d') AS end_date FROM residence_stays s WHERE id=? FOR UPDATE",
      [stayId]
    );
    const s = rows[0];
    const fail = async message => {
      await conn.rollback();
      return { status: 409, body: { message } };
    };
    if (!s || !allowed(user, s) || s.status === 'ended') {
      return await fail('Lưu trú đã kết thúc hoặc không còn thuộc khu phụ trách.');
    }
    const [apps] = await conn.execute('SELECT * FROM housing_applications WHERE id=? FOR UPDATE', [s.application_id]);
    const h = apps[0];
    if (!h || h.status !== 'approved' || h.assigned_bed_id !== s.bed_id) {
      return await fail('Dữ liệu phân chỗ không khớp. Vui lòng tải lại.');
    }
    const [areas] = await conn.execute('SELECT active FROM areas WHERE code=? FOR UPDATE', [s.area_code]);
    if (!areas[0]?.active) return await fail('Khu đã ngừng hoạt động.');
    const [current] = await conn.execute('SELECT room_id FROM beds WHERE id=?', [s.bed_id]);
    if (!current.length) return await fail('Chỗ ở hiện tại không tồn tại.');
    const roomIds = [current[0].room_id];
    const rooms = [];
    for (const id of roomIds) {
      const [r] = await conn.execute('SELECT * FROM rooms WHERE id=? FOR UPDATE', [id]);
      if (r[0]) rooms.push(r[0]);
    }
    const [currentBeds] = await conn.execute('SELECT * FROM beds WHERE room_id=? ORDER BY position FOR UPDATE', [
      current[0].room_id,
    ]);
    const currentBed = currentBeds.find(b => b.id === s.bed_id);
    if (!currentBed || currentBed.student_id !== student.id) {
      return await fail('Chỗ hiện tại không còn gắn với sinh viên.');
    }
    const currentRoom = rooms.find(r => r.id === current[0].room_id);
    if (!student.eligible || !student.gender || currentRoom.gender !== student.gender) {
      return await fail('Sinh viên không đủ điều kiện hoặc giới tính không phù hợp.');
    }
    let details = '';
    let message = '';
    if (action === 'checkin') {
      if (s.status !== 'reserved' || currentRoom.status !== 'available') {
        return await fail('Chỉ nhận phòng cho chỗ đã phân, chưa nhận và phòng đang sử dụng.');
      }
      const end = addMonths(localDate(), h.duration_months);
      await conn.execute(
        "UPDATE residence_stays SET status='active',checked_in_at=NOW(),start_date=?,end_date=? WHERE id=?",
        [localDate(), end, s.id]
      );
      details = `Nhận phòng ${s.room_code} · Chỗ ${s.position}; thời hạn ${localDate()} đến ${end}`;
      message = 'Đã xác nhận nhận phòng.';
    }
    await conn.execute('INSERT INTO residence_events(stay_id,actor_id,action,note,details) VALUES(?,?,?,?,?)', [
      s.id,
      user.id,
      action,
      note.trim(),
      details,
    ]);
    await conn.commit();
    return { status: 200, body: { message } };
  } catch (e) {
    await conn.rollback();
    if (['ER_DUP_ENTRY', 'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(e.code)) {
      return { status: 409, body: { message: 'Dữ liệu vừa thay đổi. Vui lòng tải lại và thử lại.' } };
    }
    throw e;
  } finally {
    conn.release();
  }
}
