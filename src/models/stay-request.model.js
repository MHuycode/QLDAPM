import { pool } from '../config/db.js';
import { addMonths } from './residence.model.js';
import { localDate } from './application.model.js';

export async function ensureStayRequestSchema() {
  await pool.query(`CREATE TABLE IF NOT EXISTS stay_requests (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,stay_id INT UNSIGNED NOT NULL,student_id INT UNSIGNED NOT NULL,
 area_code VARCHAR(30) NOT NULL,kind ENUM('transfer','renew','checkout') NOT NULL,
 target_room_id INT UNSIGNED NULL,target_room_code VARCHAR(30) NULL,months INT UNSIGNED NULL,
 source_bed_id INT UNSIGNED NOT NULL,source_end_date DATE NOT NULL,reason VARCHAR(1000) NOT NULL,
 status ENUM('pending','approved','rejected','cancelled') NOT NULL DEFAULT 'pending',
 review_note VARCHAR(1000) NOT NULL DEFAULT '',reviewed_by INT UNSIGNED NULL,reviewed_at DATETIME NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 pending_stay INT UNSIGNED GENERATED ALWAYS AS (CASE WHEN status='pending' THEN stay_id ELSE NULL END) STORED,
 UNIQUE KEY one_pending_change(pending_stay),FOREIGN KEY(stay_id) REFERENCES residence_stays(id) ON DELETE CASCADE,
 FOREIGN KEY(student_id) REFERENCES users(id) ON DELETE CASCADE,FOREIGN KEY(target_room_id) REFERENCES rooms(id) ON DELETE SET NULL,
 FOREIGN KEY(reviewed_by) REFERENCES users(id) ON DELETE SET NULL
 )`);
  const [columns] = await pool.query("SHOW COLUMNS FROM stay_requests LIKE 'kind'");
  if (!columns[0].Type.includes('checkout')) {
    await pool.query("ALTER TABLE stay_requests MODIFY kind ENUM('transfer','renew','checkout') NOT NULL");
  }
}

export async function getStudentStayChangeOptions(stayId, user) {
  const [stays] = await pool.execute(
    "SELECT s.*,b.room_id FROM residence_stays s JOIN beds b ON b.id=s.bed_id AND b.student_id=s.student_id WHERE s.id=? AND s.student_id=? AND s.status='active'",
    [stayId, user.id]
  );
  const s = stays[0];
  if (!s) return null;
  const [rooms] = await pool.execute(
    "SELECT r.id,r.code,r.room_type,r.capacity,COUNT(b.student_id) AS occupied FROM rooms r JOIN areas a ON a.code=r.area_code LEFT JOIN beds b ON b.room_id=r.id WHERE r.area_code=? AND r.gender=? AND r.status='available' AND a.active=1 AND r.id<>? GROUP BY r.id HAVING COUNT(b.student_id)<r.capacity ORDER BY r.code",
    [s.area_code, user.gender || '', s.room_id]
  );
  return rooms;
}

const listSelect = `SELECT q.*,DATE_FORMAT(q.source_end_date,'%Y-%m-%d') AS source_end_date,u.name AS student_name,u.student_code,s.room_code AS current_room,s.status AS stay_status FROM stay_requests q JOIN users u ON u.id=q.student_id JOIN residence_stays s ON s.id=q.stay_id`;

export async function listStudentStayRequests(studentId) {
  const [requests] = await pool.execute(
    listSelect +
      ' WHERE q.student_id=? AND NOT EXISTS (SELECT 1 FROM stay_request_hidden hidden WHERE hidden.request_id=q.id AND hidden.user_id=?) ORDER BY q.id DESC',
    [studentId, studentId]
  );
  return requests;
}

export async function listStaffStayRequests(where, params) {
  const [requests] = await pool.execute(
    listSelect + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY q.id',
    params
  );
  return requests;
}

export async function createStayRequestInDb(studentId, stayId, { kind, roomId, months, reason }) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [users] = await conn.execute('SELECT * FROM users WHERE id=? FOR UPDATE', [studentId]);
    const u = users[0];
    const [stays] = await conn.execute(
      "SELECT s.*,DATE_FORMAT(end_date,'%Y-%m-%d') AS end_date FROM residence_stays s WHERE s.id=? AND s.student_id=? FOR UPDATE",
      [stayId, u.id]
    );
    const s = stays[0];
    const fail = async (m, code = 409) => {
      await conn.rollback();
      return { status: code, body: { message: m } };
    };
    if (!s) return await fail('Không có lưu trú thuộc tài khoản của bạn.', 404);
    if (kind === 'checkout' ? !['reserved', 'active'].includes(s.status) : s.status !== 'active' || !u.eligible) {
      return await fail('Lưu trú hoặc điều kiện không cho phép gửi yêu cầu này.');
    }
    const [pending] = await conn.execute("SELECT id FROM stay_requests WHERE stay_id=? AND status='pending'", [s.id]);
    if (pending.length) return await fail('Bạn đang có yêu cầu chuyển/gia hạn/trả phòng chờ duyệt.');
    let target = null;
    if (kind === 'transfer') {
      const [rooms] = await conn.execute(
        'SELECT r.*,COUNT(b.student_id) AS occupied FROM rooms r JOIN areas a ON a.code=r.area_code LEFT JOIN beds b ON b.room_id=r.id WHERE r.id=? AND a.active=1 GROUP BY r.id',
        [roomId]
      );
      target = rooms[0];
      const [old] = await conn.execute('SELECT room_id FROM beds WHERE id=? AND student_id=?', [s.bed_id, u.id]);
      if (
        !target ||
        !old.length ||
        target.id === old[0].room_id ||
        target.area_code !== s.area_code ||
        target.gender !== u.gender ||
        target.status !== 'available' ||
        Number(target.occupied) >= target.capacity
      ) {
        return await fail('Phòng muốn chuyển không phù hợp hoặc đã đầy.');
      }
    }
    const [r] = await conn.execute(
      'INSERT INTO stay_requests(stay_id,student_id,area_code,kind,target_room_id,target_room_code,months,source_bed_id,source_end_date,reason) VALUES(?,?,?,?,?,?,?,?,?,?)',
      [
        s.id,
        u.id,
        s.area_code,
        kind,
        target?.id ?? null,
        target?.code ?? null,
        kind === 'renew' ? months : null,
        s.bed_id,
        s.end_date,
        reason.trim(),
      ]
    );
    await conn.execute('INSERT INTO residence_events(stay_id,actor_id,action,note,details) VALUES(?,?,?,?,?)', [
      s.id,
      u.id,
      'request_' + kind,
      reason.trim(),
      kind === 'transfer'
        ? 'Gửi yêu cầu chuyển đến phòng ' + target.code
        : kind === 'renew'
          ? 'Gửi yêu cầu gia hạn ' + months + ' tháng'
          : 'Sinh viên yêu cầu trả/hủy chỗ phòng ' + s.room_code,
    ]);
    await conn.commit();
    return {
      status: 201,
      body: { message: 'Đã gửi yêu cầu. Phòng/thời hạn chỉ thay đổi sau khi được duyệt.', id: r.insertId },
    };
  } catch (e) {
    await conn.rollback();
    if (e.code === 'ER_DUP_ENTRY') return { status: 409, body: { message: 'Đã có yêu cầu chờ duyệt.' } };
    throw e;
  } finally {
    conn.release();
  }
}

export async function cancelStayRequestInDb(studentId, requestId) {
  const [r] = await pool.execute(
    "UPDATE stay_requests SET status='cancelled' WHERE id=? AND student_id=? AND status='pending'",
    [requestId, studentId]
  );
  return r.affectedRows > 0;
}

export async function reviewStayRequestInDb(user, requestId, action, note, allowed) {
  const conn = await pool.getConnection();
  try {
    const [lookup] = await conn.execute('SELECT * FROM stay_requests WHERE id=?', [requestId]);
    if (!lookup.length || !allowed(user, lookup[0])) {
      return { status: 404, body: { message: 'Không tìm thấy yêu cầu trong khu phụ trách.' } };
    }
    await conn.beginTransaction();
    const [users] = await conn.execute('SELECT * FROM users WHERE id=? FOR UPDATE', [lookup[0].student_id]);
    const u = users[0];
    const [stays] = await conn.execute(
      "SELECT s.*,DATE_FORMAT(end_date,'%Y-%m-%d') AS end_date FROM residence_stays s WHERE id=? FOR UPDATE",
      [lookup[0].stay_id]
    );
    const s = stays[0];
    const [requests] = await conn.execute(
      "SELECT q.*,DATE_FORMAT(source_end_date,'%Y-%m-%d') AS source_end_date FROM stay_requests q WHERE id=? FOR UPDATE",
      [requestId]
    );
    const q = requests[0];
    const fail = async m => {
      await conn.rollback();
      return { status: 409, body: { message: m } };
    };
    if (!q || q.status !== 'pending' || !s || !allowed(user, q)) {
      return await fail('Yêu cầu đã được xử lý hoặc thay đổi.');
    }
    let details =
      'Từ chối yêu cầu ' +
      (q.kind === 'transfer' ? 'chuyển phòng' : q.kind === 'renew' ? 'gia hạn' : 'trả/hủy chỗ');
    if (action === 'approve') {
      if (
        (q.kind === 'checkout'
          ? !['reserved', 'active'].includes(s.status)
          : s.status !== 'active' || !u.eligible || s.end_date !== q.source_end_date) ||
        s.bed_id !== q.source_bed_id
      ) {
        return await fail('Lưu trú/điều kiện đã thay đổi, không thể duyệt yêu cầu cũ.');
      }
      const [h] = await conn.execute('SELECT * FROM housing_applications WHERE id=? FOR UPDATE', [s.application_id]);
      if (!h[0] || h[0].assigned_bed_id !== s.bed_id || h[0].status !== 'approved') {
        return await fail('Dữ liệu chỗ ở không khớp.');
      }
      const [areas] = await conn.execute('SELECT active FROM areas WHERE code=? FOR UPDATE', [s.area_code]);
      if (q.kind !== 'checkout' && !areas[0]?.active) return await fail('Khu đã ngừng hoạt động.');
      const [oldRows] = await conn.execute('SELECT room_id FROM beds WHERE id=?', [s.bed_id]);
      if (!oldRows.length) return await fail('Chỗ hiện tại không tồn tại.');
      const roomIds = [...new Set([oldRows[0].room_id, q.kind === 'transfer' ? q.target_room_id : null].filter(Boolean))].sort(
        (a, b) => a - b
      );
      const locked = [];
      for (const id of roomIds) {
        const [r] = await conn.execute('SELECT * FROM rooms WHERE id=? FOR UPDATE', [id]);
        if (r[0]) locked.push(r[0]);
      }
      const [oldBeds] = await conn.execute('SELECT * FROM beds WHERE room_id=? ORDER BY position FOR UPDATE', [
        oldRows[0].room_id,
      ]);
      const old = oldBeds.find(b => b.id === s.bed_id);
      if (!old || old.student_id !== u.id) return await fail('Sinh viên không còn giữ chỗ hiện tại.');
      if (q.kind === 'renew') {
        const room = locked.find(r => r.id === old.room_id);
        if (!room || room.status !== 'available' || room.gender !== u.gender) {
          return await fail('Phòng hoặc giới tính không phù hợp.');
        }
        const end = addMonths(s.end_date > localDate() ? s.end_date : localDate(), q.months);
        await conn.execute('UPDATE residence_stays SET end_date=? WHERE id=?', [end, s.id]);
        details = 'Duyệt gia hạn ' + q.months + ' tháng: ' + s.end_date + ' → ' + end;
      } else if (q.kind === 'transfer') {
        const target = locked.find(r => r.id === q.target_room_id);
        if (
          !target ||
          target.id === old.room_id ||
          target.area_code !== s.area_code ||
          target.gender !== u.gender ||
          target.status !== 'available'
        ) {
          return await fail('Phòng sinh viên yêu cầu không còn phù hợp.');
        }
        const [beds] = await conn.execute('SELECT * FROM beds WHERE room_id=? ORDER BY position FOR UPDATE', [
          target.id,
        ]);
        const bed = beds.find(b => b.student_id === null);
        if (!bed || beds.filter(b => b.student_id !== null).length >= target.capacity) {
          return await fail('Phòng muốn chuyển đã đầy. Chỗ cũ vẫn được giữ nguyên.');
        }
        await conn.execute(
          'UPDATE support_tickets SET departed_at=NOW() WHERE stay_id=? AND area_code=? AND room_code=? AND departed_at IS NULL',
          [s.id, s.area_code, s.room_code]
        );
        await conn.execute('UPDATE beds SET student_id=NULL WHERE id=?', [old.id]);
        await conn.execute('UPDATE beds SET student_id=? WHERE id=? AND student_id IS NULL', [u.id, bed.id]);
        await conn.execute('UPDATE residence_stays SET bed_id=?,room_code=?,position=?,room_type=? WHERE id=?', [
          bed.id,
          target.code,
          bed.position,
          target.room_type,
          s.id,
        ]);
        await conn.execute('UPDATE housing_applications SET assigned_bed_id=? WHERE id=?', [bed.id, s.application_id]);
        details = 'Duyệt chuyển ' + s.room_code + ' → ' + target.code + ' theo yêu cầu sinh viên';
      } else {
        await conn.execute('UPDATE support_tickets SET departed_at=NOW() WHERE stay_id=? AND departed_at IS NULL', [
          s.id,
        ]);
        await conn.execute('UPDATE beds SET student_id=NULL WHERE id=?', [old.id]);
        await conn.execute("UPDATE residence_stays SET status='ended',bed_id=NULL,checked_out_at=NOW() WHERE id=?", [
          s.id,
        ]);
        await conn.execute("UPDATE housing_applications SET status='completed',assigned_bed_id=NULL WHERE id=?", [
          s.application_id,
        ]);
        details =
          (s.status === 'reserved' ? 'Duyệt hủy chỗ chưa nhận' : 'Duyệt trả phòng') +
          ' ' +
          s.room_code +
          ' theo yêu cầu sinh viên';
      }
    }
    await conn.execute('UPDATE stay_requests SET status=?,review_note=?,reviewed_by=?,reviewed_at=NOW() WHERE id=?', [
      action === 'approve' ? 'approved' : 'rejected',
      note.trim(),
      user.id,
      q.id,
    ]);
    await conn.execute('INSERT INTO residence_events(stay_id,actor_id,action,note,details) VALUES(?,?,?,?,?)', [
      s.id,
      user.id,
      action === 'approve' ? q.kind : 'request_rejected',
      note.trim(),
      details,
    ]);
    await conn.commit();
    return {
      status: 200,
      body: {
        message: action === 'approve' ? 'Đã duyệt và thực hiện đúng yêu cầu sinh viên.' : 'Đã từ chối yêu cầu.',
      },
    };
  } catch (e) {
    await conn.rollback();
    if (['ER_DUP_ENTRY', 'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(e.code)) {
      return { status: 409, body: { message: 'Dữ liệu vừa thay đổi. Hãy tải lại và thử lại.' } };
    }
    throw e;
  } finally {
    conn.release();
  }
}
