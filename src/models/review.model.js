import { pool } from '../config/db.js';
import { createStay } from './residence.model.js';

export async function ensureReviewSchema() {
  const additions = {
    review_note: "VARCHAR(1000) NOT NULL DEFAULT ''",
    reviewed_by: 'INT UNSIGNED NULL',
    reviewed_at: 'DATETIME NULL',
    assigned_bed_id: 'INT UNSIGNED NULL',
    assigned_at: 'DATETIME NULL',
  };
  for (const [column, definition] of Object.entries(additions)) {
    const [rows] = await pool.query(`SHOW COLUMNS FROM housing_applications LIKE '${column}'`);
    if (!rows.length) await pool.query(`ALTER TABLE housing_applications ADD COLUMN ${column} ${definition}`);
  }
  await pool.query(`CREATE TABLE IF NOT EXISTS application_events (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,application_id INT UNSIGNED NOT NULL,
 actor_id INT UNSIGNED NULL,action VARCHAR(20) NOT NULL,status VARCHAR(20) NOT NULL,
 note VARCHAR(1000) NOT NULL DEFAULT '',created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(application_id) REFERENCES housing_applications(id) ON DELETE CASCADE,
 FOREIGN KEY(actor_id) REFERENCES users(id) ON DELETE SET NULL
 )`);
}

export async function listStaffApplications(where, params) {
  const [applications] = await pool.execute(
    `SELECT h.*,DATE_FORMAT(h.arrival_date,'%Y-%m-%d') AS arrival_date,u.eligible,u.gender AS current_gender,u.name AS current_name,u.email,a.name AS area_name,pr.id AS preferred_room_id,pr.capacity AS preferred_capacity,pr.status AS preferred_status,a.active AS area_active,(SELECT COUNT(*) FROM beds pb WHERE pb.room_id=h.room_id AND pb.student_id IS NOT NULL) AS preferred_occupied,b.position AS assigned_position,r.code AS assigned_room_code,r.area_code AS assigned_area_code FROM housing_applications h JOIN users u ON u.id=h.student_id LEFT JOIN areas a ON a.code=h.area_code LEFT JOIN rooms pr ON pr.id=h.room_id LEFT JOIN beds b ON b.id=h.assigned_bed_id AND b.student_id=h.student_id LEFT JOIN rooms r ON r.id=b.room_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY h.created_at,h.id`,
    params
  );
  return applications;
}

export async function getApplicationOptions(applicationId) {
  const [rows] = await pool.execute(
    'SELECT h.*,u.gender AS current_gender,u.eligible FROM housing_applications h JOIN users u ON u.id=h.student_id WHERE h.id=?',
    [applicationId]
  );
  const h = rows[0];
  if (!h) return null;
  const [roomRows] = await pool.execute(
    'SELECT r.code,r.capacity,r.status,a.active,COUNT(b.student_id) AS occupied FROM rooms r JOIN areas a ON a.code=r.area_code LEFT JOIN beds b ON b.room_id=r.id WHERE r.id=? GROUP BY r.id',
    [h.room_id]
  );
  const preferredRoom = roomRows[0] || null;
  const [events] = await pool.execute(
    'SELECT e.action,e.status,e.note,e.created_at,u.name AS actor_name FROM application_events e LEFT JOIN users u ON u.id=e.actor_id WHERE e.application_id=? ORDER BY e.id',
    [h.id]
  );
  return { application: h, preferredRoom, events };
}

const event = (conn, h, user, action, status, note) =>
  conn.execute('INSERT INTO application_events(application_id,actor_id,action,status,note) VALUES(?,?,?,?,?)', [
    h.id,
    user.id,
    action,
    status,
    note,
  ]);

export async function reviewApplicationInDb(user, applicationId, action, note, allowed) {
  const conn = await pool.getConnection();
  try {
    // All decisions for one student lock their account before the application.
    const [lookup] = await conn.execute('SELECT student_id,area_code FROM housing_applications WHERE id=?', [
      applicationId,
    ]);
    if (!lookup.length) return { status: 404, body: { message: 'Hồ sơ không tồn tại.' } };
    if (!allowed(user, lookup[0])) return { status: 403, body: { message: 'Hồ sơ không thuộc khu phụ trách.' } };
    await conn.beginTransaction();
    const [students] = await conn.execute('SELECT * FROM users WHERE id=? FOR UPDATE', [lookup[0].student_id]);
    const [rows] = await conn.execute('SELECT * FROM housing_applications WHERE id=? FOR UPDATE', [applicationId]);
    const h = rows[0];
    const student = students[0];
    if (!h || !student || !allowed(user, h)) {
      await conn.rollback();
      return { status: 409, body: { message: 'Hồ sơ đã thay đổi. Vui lòng tải lại.' } };
    }
    const [occupied] = await conn.execute('SELECT id FROM beds WHERE student_id=?', [student.id]);

    const handleDecision = async () => {
      if (
        !['pending', 'waitlisted', 'approved'].includes(h.status) ||
        occupied.some(b => b.id !== h.held_bed_id) ||
        h.assigned_bed_id
      ) {
        return { error: 'Hồ sơ đã kết thúc hoặc đã được duyệt giữ chỗ, không thể xét duyệt lại.' };
      }
      const status = { approve: 'approved', reject: 'rejected', waitlist: 'waitlisted' }[action];
      if (action !== 'approve' && h.status === status) return { error: 'Hồ sơ đã ở trạng thái này.' };
      if (action === 'approve') {
        if (!student.eligible || !student.gender || student.gender !== h.gender) {
          return { error: 'Sinh viên chưa đủ điều kiện hoặc thông tin giới tính đã thay đổi.' };
        }
        const [areas] = await conn.execute('SELECT active FROM areas WHERE code=? FOR UPDATE', [h.area_code]);
        if (!areas[0]?.active) return { error: 'Khu đăng kí đã ngừng hoạt động.' };
        const [rooms] = await conn.execute('SELECT * FROM rooms WHERE id=? FOR UPDATE', [h.room_id]);
        const room = rooms[0];
        if (
          !room ||
          room.area_code !== h.area_code ||
          room.status !== 'available' ||
          room.gender !== student.gender ||
          room.room_type !== h.room_type
        ) {
          return { error: 'Phòng sinh viên đăng kí không còn phù hợp hoặc đã ngừng sử dụng. Không tự động đổi phòng.' };
        }
        const [beds] = await conn.execute('SELECT * FROM beds WHERE room_id=? ORDER BY position FOR UPDATE', [room.id]);
        const held = beds.find(b => b.id === h.held_bed_id && b.student_id === student.id);
        const bed = held || beds.find(b => b.student_id === null);
        if (!held && (!bed || beds.filter(b => b.student_id !== null).length >= room.capacity)) {
          const feedback = note.trim() || 'Phòng đăng kí đã đầy, chờ có chỗ trống.';
          if (h.status !== 'waitlisted') {
            await conn.execute(
              "UPDATE housing_applications SET status='waitlisted',review_note=?,reviewed_by=?,reviewed_at=NOW() WHERE id=?",
              [feedback, user.id, h.id]
            );
            await event(conn, h, user, 'waitlist', 'waitlisted', feedback);
          }
          return {
            status: 'waitlisted',
            message: 'Phòng đăng kí đã đầy. Hồ sơ được giữ trong danh sách chờ; chưa giữ chỗ.',
          };
        }
        const [updated] = held
          ? [{ affectedRows: 1 }]
          : await conn.execute('UPDATE beds SET student_id=? WHERE id=? AND student_id IS NULL', [student.id, bed.id]);
        if (updated.affectedRows !== 1) return { error: 'Phòng vừa hết chỗ. Hãy tải lại danh sách.' };
        await conn.execute(
          'UPDATE housing_applications SET status=?,review_note=?,reviewed_by=?,reviewed_at=NOW(),assigned_bed_id=?,assigned_at=NOW(),held_bed_id=NULL WHERE id=?',
          ['approved', note.trim(), user.id, bed.id, h.id]
        );
        await createStay(conn, h, room, bed);
        await event(conn, h, user, 'approve', 'approved', note.trim());
        await event(
          conn,
          h,
          user,
          'reserve',
          'approved',
          'Hệ thống giữ chỗ trong đúng phòng sinh viên đăng kí: ' + room.code + ' · ' + room.area_code
        );
        return { message: 'Đã duyệt đúng phòng ' + room.code + ' sinh viên đăng kí. Có thể làm thủ tục nhận phòng.' };
      }
      if (h.held_bed_id) {
        await conn.execute('SELECT id FROM rooms WHERE id=? FOR UPDATE', [h.room_id]);
        await conn.execute('UPDATE beds SET student_id=NULL WHERE id=? AND student_id=?', [h.held_bed_id, student.id]);
      }
      await conn.execute(
        'UPDATE housing_applications SET status=?,review_note=?,reviewed_by=?,reviewed_at=NOW(),held_bed_id=NULL WHERE id=?',
        [status, note.trim(), user.id, h.id]
      );
      await event(conn, h, user, action, status, note.trim());
      return {
        message:
          action === 'reject'
            ? 'Đã từ chối hồ sơ.'
            : 'Đã đưa hồ sơ vào danh sách chờ của phòng đã đăng kí.',
      };
    };

    const result = await handleDecision();
    if (result.error) {
      await conn.rollback();
      return { status: result.code || 409, body: { message: result.error } };
    }
    await conn.commit();
    return { status: 200, body: result };
  } catch (e) {
    await conn.rollback();
    if (['ER_DUP_ENTRY', 'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(e.code)) {
      return {
        status: 409,
        body: { message: 'Dữ liệu vừa được xử lý bởi người khác. Hãy tải lại danh sách và thử lại.' },
      };
    }
    throw e;
  } finally {
    conn.release();
  }
}
