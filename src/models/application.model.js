import { pool } from '../config/db.js';

export async function ensureApplicationSchema() {
  const [columns] = await pool.query("SHOW COLUMNS FROM users LIKE 'eligible'");
  if (!columns.length) await pool.query('ALTER TABLE users ADD COLUMN eligible BOOLEAN NOT NULL DEFAULT TRUE');
  await pool.query(`CREATE TABLE IF NOT EXISTS housing_applications (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,student_id INT UNSIGNED NOT NULL,
 room_id INT UNSIGNED NULL,area_code VARCHAR(30) NOT NULL,room_code VARCHAR(30) NOT NULL,
 room_type VARCHAR(80) NOT NULL,student_name VARCHAR(100) NOT NULL,student_code VARCHAR(20) NOT NULL,
 gender ENUM('male','female') NOT NULL,phone VARCHAR(20) NOT NULL,school VARCHAR(100) NOT NULL,
 arrival_date DATE NOT NULL,duration_months INT UNSIGNED NOT NULL,notes VARCHAR(1000) NOT NULL DEFAULT '',
 status ENUM('pending','waitlisted','approved','rejected','cancelled') NOT NULL DEFAULT 'pending',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 active_student INT UNSIGNED GENERATED ALWAYS AS (CASE WHEN status IN ('pending','waitlisted','approved') THEN student_id ELSE NULL END) STORED,
 UNIQUE KEY one_active_application(active_student),INDEX student_history(student_id,created_at),
 FOREIGN KEY(student_id) REFERENCES users(id) ON DELETE CASCADE,
 FOREIGN KEY(room_id) REFERENCES rooms(id) ON DELETE SET NULL
 )`);
  const [holds] = await pool.query("SHOW COLUMNS FROM housing_applications LIKE 'held_bed_id'");
  if (!holds.length) await pool.query('ALTER TABLE housing_applications ADD COLUMN held_bed_id INT UNSIGNED NULL');
}

export const localDate = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

export async function listStudentAvailableRooms(where, params) {
  const [rooms] = await pool.execute(
    `SELECT r.id,r.code,r.area_code,a.name AS area_name,a.address,r.gender,r.room_type,r.capacity,COUNT(b.student_id) AS occupied FROM rooms r JOIN areas a ON a.code=r.area_code LEFT JOIN beds b ON b.room_id=r.id WHERE ${where.join(' AND ')} GROUP BY r.id ORDER BY r.area_code,r.code`,
    params
  );
  return rooms.map(r => ({ ...r, available: r.capacity - Number(r.occupied) }));
}

export async function getStudentApplicationsData(user) {
  const [applications] = await pool.execute(
    "SELECT h.id,h.held_bed_id,h.room_id,h.area_code,h.room_code,h.room_type,h.student_name,h.student_code,h.gender,h.phone,h.school,DATE_FORMAT(h.arrival_date,'%Y-%m-%d') AS arrival_date,h.duration_months,h.notes,h.status,h.review_note,h.reviewed_at,h.assigned_at,ab.position AS assigned_position,ar.code AS assigned_room_code,ar.area_code AS assigned_area_code,h.created_at,h.updated_at,r.status AS room_status,a.name AS area_name,a.active AS area_active FROM housing_applications h LEFT JOIN beds ab ON ab.id=h.assigned_bed_id AND ab.student_id=h.student_id LEFT JOIN rooms ar ON ar.id=ab.room_id LEFT JOIN rooms r ON r.id=h.room_id LEFT JOIN areas a ON a.code=h.area_code WHERE h.student_id=? AND NOT EXISTS (SELECT 1 FROM application_hidden hidden WHERE hidden.application_id=h.id AND hidden.user_id=?) ORDER BY h.created_at DESC,h.id DESC",
    [user.id, user.id]
  );
  const [beds] = await pool.execute(
    "SELECT id FROM residence_stays WHERE student_id=? AND status IN ('reserved','active')",
    [user.id]
  );
  const [active] = await pool.execute(
    "SELECT id FROM housing_applications WHERE student_id=? AND status IN ('pending','waitlisted','approved') LIMIT 1",
    [user.id]
  );
  return {
    applications,
    hasActiveApplication: active.length > 0,
    eligible: Boolean(user.eligible),
    hasAccommodation: beds.length > 0,
    today: localDate(),
  };
}

export async function createApplicationInDb(studentId, { roomId, phone, arrivalDate, durationMonths, notes }) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [users] = await conn.execute('SELECT * FROM users WHERE id=? FOR UPDATE', [studentId]);
    const student = users[0];
    if (!student?.eligible) {
      await conn.rollback();
      return { status: 403, body: { message: 'Bạn chưa đủ điều kiện đăng kí lưu trú. Vui lòng liên hệ ban quản lý.' } };
    }
    if (!student.student_code) {
      await conn.rollback();
      return { status: 409, body: { message: 'Tài khoản thiếu mã số sinh viên. Vui lòng liên hệ ban quản lý để bổ sung.' } };
    }
    const school = student.school;
    if (!school || school.trim().length < 2) {
      await conn.rollback();
      return { status: 409, body: { message: 'Hãy bổ sung trường đang theo học tại Hồ sơ cá nhân trước khi đăng kí chỗ ở.' } };
    }
    const gender = student.gender;
    if (!['male', 'female'].includes(gender)) {
      await conn.rollback();
      return { status: 409, body: { message: 'Tài khoản cũ chưa có giới tính. Hãy bổ sung tại Hồ sơ cá nhân trước khi đăng kí chỗ ở.' } };
    }
    const [active] = await conn.execute(
      "SELECT id FROM housing_applications WHERE student_id=? AND status IN ('pending','waitlisted','approved')",
      [student.id]
    );
    if (active.length) {
      await conn.rollback();
      return { status: 409, body: { message: 'Bạn đã có hồ sơ đang xử lý hoặc đã được duyệt. Không thể gửi thêm.' } };
    }
    const [beds] = await conn.execute('SELECT id FROM beds WHERE student_id=?', [student.id]);
    if (beds.length) {
      await conn.rollback();
      return { status: 409, body: { message: 'Bạn đã có chỗ ở, không thể tạo đăng kí mới.' } };
    }
    const [rooms] = await conn.execute('SELECT * FROM rooms WHERE id=? FOR UPDATE', [roomId]);
    const room = rooms[0];
    if (!room || room.status !== 'available') {
      await conn.rollback();
      return { status: 409, body: { message: 'Phòng không còn nhận đăng kí. Hãy chọn phòng khác.' } };
    }
    const [areas] = await conn.execute('SELECT active FROM areas WHERE code=?', [room.area_code]);
    if (!areas[0]?.active || room.gender !== gender) {
      await conn.rollback();
      return { status: 400, body: { message: 'Khu ngừng hoạt động hoặc giới tính không phù hợp với phòng.' } };
    }
    const [result] = await conn.execute(
      'INSERT INTO housing_applications(student_id,room_id,area_code,room_code,room_type,student_name,student_code,gender,phone,school,arrival_date,duration_months,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [
        student.id,
        room.id,
        room.area_code,
        room.code,
        room.room_type,
        student.name,
        student.student_code,
        gender,
        phone,
        school.trim(),
        arrivalDate,
        durationMonths,
        notes.trim(),
      ]
    );
    const [roomBeds] = await conn.execute('SELECT * FROM beds WHERE room_id=? ORDER BY position FOR UPDATE', [room.id]);
    const bed =
      roomBeds.filter(b => b.student_id !== null).length < room.capacity
        ? roomBeds.find(b => b.student_id === null)
        : null;
    const status = bed ? 'pending' : 'waitlisted';
    if (bed) await conn.execute('UPDATE beds SET student_id=? WHERE id=?', [student.id, bed.id]);
    await conn.execute('UPDATE housing_applications SET status=?,held_bed_id=? WHERE id=?', [
      status,
      bed?.id ?? null,
      result.insertId,
    ]);
    await conn.execute(
      "INSERT INTO application_events(application_id,actor_id,action,status,note) VALUES(?,?,'created',?,?)",
      [
        result.insertId,
        student.id,
        status,
        bed ? 'Đã giữ chỗ khi gửi đăng kí.' : 'Phòng đã đầy, đăng kí vào danh sách chờ.',
      ]
    );
    await conn.commit();
    return {
      status: 201,
      body: {
        status,
        message: bed
          ? 'Đã gửi hồ sơ và giữ 1 chỗ trong phòng. Vui lòng chờ xét duyệt.'
          : 'Phòng đã đầy. Hồ sơ đã được đưa vào danh sách chờ.',
        id: result.insertId,
      },
    };
  } catch (e) {
    await conn.rollback();
    if (e.code === 'ER_DUP_ENTRY') {
      return { status: 409, body: { message: 'Bạn đã có hồ sơ đang xử lý.' } };
    }
    throw e;
  } finally {
    conn.release();
  }
}

export async function cancelApplicationInDb(studentId, applicationId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('SELECT id FROM users WHERE id=? FOR UPDATE', [studentId]);
    const [rows] = await conn.execute('SELECT * FROM housing_applications WHERE id=? AND student_id=? FOR UPDATE', [
      applicationId,
      studentId,
    ]);
    const h = rows[0];
    if (!h || !['pending', 'waitlisted'].includes(h.status)) {
      await conn.rollback();
      return {
        status: 409,
        body: { message: 'Chỉ được rút hồ sơ của bạn đang chờ xét duyệt hoặc trong danh sách chờ.' },
      };
    }
    if (h.held_bed_id) {
      await conn.execute('SELECT id FROM rooms WHERE id=? FOR UPDATE', [h.room_id]);
      await conn.execute('UPDATE beds SET student_id=NULL WHERE id=? AND student_id=?', [h.held_bed_id, studentId]);
    }
    await conn.execute("UPDATE housing_applications SET status='cancelled',held_bed_id=NULL WHERE id=?", [h.id]);
    await conn.execute(
      "INSERT INTO application_events(application_id,actor_id,action,status,note) VALUES(?,?,'cancel','cancelled',?)",
      [h.id, studentId, 'Sinh viên rút hồ sơ và trả lại chỗ đã giữ (nếu có).']
    );
    await conn.commit();
    return { status: 200, body: { message: 'Đã rút hồ sơ và trả lại chỗ đã giữ (nếu có).' } };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}
