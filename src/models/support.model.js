import { pool } from '../config/db.js';

export async function ensureSupportSchema() {
  await pool.query(`CREATE TABLE IF NOT EXISTS support_tickets (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,student_id INT UNSIGNED NOT NULL,stay_id INT UNSIGNED NULL,
 area_code VARCHAR(30) NOT NULL,room_code VARCHAR(30) NOT NULL,category ENUM('damage','repair','other') NOT NULL,
 priority ENUM('normal','urgent') NOT NULL DEFAULT 'normal',title VARCHAR(150) NOT NULL,description VARCHAR(2000) NOT NULL,
 status ENUM('submitted','accepted','in_progress','resolved','closed','rejected','cancelled') NOT NULL DEFAULT 'submitted',
 assigned_to INT UNSIGNED NULL,version INT UNSIGNED NOT NULL DEFAULT 1,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 INDEX ticket_area_status(area_code,status),INDEX ticket_student(student_id),
 FOREIGN KEY(student_id) REFERENCES users(id) ON DELETE CASCADE,FOREIGN KEY(stay_id) REFERENCES residence_stays(id) ON DELETE SET NULL,
 FOREIGN KEY(assigned_to) REFERENCES users(id) ON DELETE SET NULL
 )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS support_events (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,ticket_id INT UNSIGNED NOT NULL,actor_id INT UNSIGNED NULL,
 action VARCHAR(25) NOT NULL,status VARCHAR(20) NOT NULL,note TEXT NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE,
 FOREIGN KEY(actor_id) REFERENCES users(id) ON DELETE SET NULL
 )`);
  // Merge legacy processing stages; keep all event history and the original receiver.
  await pool.query("UPDATE support_tickets SET status='in_progress',version=version+1 WHERE status IN ('accepted','resolved')");
  const [departureColumns] = await pool.query("SHOW COLUMNS FROM support_tickets LIKE 'departed_at'");
  if (!departureColumns.length) await pool.query('ALTER TABLE support_tickets ADD COLUMN departed_at DATETIME NULL');
  await pool.query(
    "UPDATE support_tickets t SET departed_at=NOW() WHERE departed_at IS NULL AND NOT EXISTS (SELECT 1 FROM residence_stays s WHERE s.id=t.stay_id AND s.student_id=t.student_id AND s.status='active' AND s.area_code=t.area_code AND s.room_code=t.room_code)"
  );
  const [eventColumns] = await pool.query("SHOW COLUMNS FROM support_events LIKE 'note'");
  if (eventColumns[0].Type !== 'text') await pool.query('ALTER TABLE support_events MODIFY note TEXT NOT NULL');
}

const selectTicket = `SELECT t.*,u.name AS student_name,u.student_code,u.email,u.phone,handler.name AS handler_name FROM support_tickets t JOIN users u ON u.id=t.student_id LEFT JOIN users handler ON handler.id=t.assigned_to`;
const log = (conn, ticketId, actorId, action, status, note) =>
  conn.execute('INSERT INTO support_events(ticket_id,actor_id,action,status,note) VALUES(?,?,?,?,?)', [
    ticketId,
    actorId,
    action,
    status,
    note,
  ]);

export async function listSupportTickets(user, where, params) {
  const [tickets] = await pool.execute(
    selectTicket + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY t.updated_at DESC,t.id DESC',
    params
  );
  let stay = null;
  if (user.role === 'student') {
    const [rows] = await pool.execute("SELECT id,room_code,area_code FROM residence_stays WHERE student_id=? AND status='active'", [
      user.id,
    ]);
    stay = rows[0] || null;
  }
  return { tickets, stay };
}

export async function getSupportTicketDetail(ticketId) {
  const [rows] = await pool.execute(selectTicket + ' WHERE t.id=?', [ticketId]);
  const ticket = rows[0];
  if (!ticket) return null;
  const [events] = await pool.execute(
    'SELECT e.action,e.status,e.note,e.created_at,u.name AS actor_name FROM support_events e LEFT JOIN users u ON u.id=e.actor_id WHERE e.ticket_id=? ORDER BY e.id',
    [ticket.id]
  );
  return { ticket, events };
}

export async function createSupportTicketInDb(studentId, { title, description, category, priority }) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('SELECT id FROM users WHERE id=? FOR UPDATE', [studentId]);
    const [stays] = await conn.execute("SELECT * FROM residence_stays WHERE student_id=? AND status='active' FOR UPDATE", [
      studentId,
    ]);
    const stay = stays[0];
    if (!stay) {
      await conn.rollback();
      return {
        status: 409,
        body: { message: 'Bạn cần nhận phòng và đang lưu trú để gửi yêu cầu hỗ trợ phòng ở.' },
      };
    }
    const [duplicate] = await conn.execute(
      "SELECT id FROM support_tickets WHERE student_id=? AND area_code=? AND room_code=? AND title=? AND category=? AND status IN ('submitted','accepted','in_progress','resolved')",
      [studentId, stay.area_code, stay.room_code, title.trim(), category]
    );
    if (duplicate.length) {
      await conn.rollback();
      return {
        status: 409,
        body: { message: 'Bạn đã có yêu cầu tương tự đang xử lý. Hãy mở yêu cầu đó để theo dõi.' },
      };
    }
    const [r] = await conn.execute(
      'INSERT INTO support_tickets(student_id,stay_id,area_code,room_code,title,description,category,priority) VALUES(?,?,?,?,?,?,?,?)',
      [studentId, stay.id, stay.area_code, stay.room_code, title.trim(), description.trim(), category, priority]
    );
    await log(conn, r.insertId, studentId, 'created', 'submitted', 'Sinh viên gửi yêu cầu.');
    await conn.commit();
    return { status: 201, body: { message: 'Đã gửi yêu cầu hỗ trợ đến quản lý khu.', id: r.insertId } };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

export async function changeSupportTicketInDb(user, ticketId, { status, note, assignedTo, version, action }, studentAction, canRead) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute('SELECT * FROM support_tickets WHERE id=? FOR UPDATE', [ticketId]);
    const t = rows[0];
    if (!t || !canRead(user, t)) {
      await conn.rollback();
      return { status: 404, body: { message: 'Không tìm thấy yêu cầu trong phạm vi của bạn.' } };
    }
    if (t.version !== version) {
      await conn.rollback();
      return {
        status: 409,
        body: { message: 'Yêu cầu vừa được cập nhật. Đóng rồi mở lại để xem thông tin mới nhất.' },
      };
    }
    let next;
    let handler = t.assigned_to;
    let eventAction;
    let handlerName = '';
    if (studentAction && t.departed_at) {
      await conn.rollback();
      return { status: 409, body: { message: 'Yêu cầu thuộc phòng bạn đã rời khỏi, chỉ xem lịch sử.' } };
    }
    if (studentAction) {
      const rules = { cancel: ['submitted', 'cancelled'], confirm: ['in_progress', 'closed'] };
      const rule = rules[action];
      if (t.status !== rule[0]) {
        await conn.rollback();
        return { status: 409, body: { message: 'Trạng thái hiện tại không cho phép thao tác này.' } };
      }
      next = rule[1];
      eventAction = action;
    } else {
      const allowed = { submitted: ['in_progress', 'rejected'], in_progress: ['in_progress'] };
      if (!(allowed[t.status] || []).includes(status)) {
        await conn.rollback();
        return { status: 409, body: { message: 'Không thể chuyển trạng thái theo thứ tự này.' } };
      }
      next = status;
      eventAction = 'updated';
      const receiver = t.assigned_to ?? (t.status === 'submitted' && next === 'in_progress' ? user.id : null);
      if (assignedTo !== undefined && assignedTo !== receiver) {
        await conn.rollback();
        return {
          status: 400,
          body: { message: 'Người tiếp nhận được cố định theo tài khoản tiếp nhận yêu cầu và không thể thay đổi.' },
        };
      }
      handler = receiver;
      if (t.status === 'submitted' && next === 'in_progress' && !t.assigned_to) handlerName = user.name;
    }
    await conn.execute('UPDATE support_tickets SET status=?,assigned_to=?,version=version+1 WHERE id=?', [
      next,
      handler,
      t.id,
    ]);
    const feedback =
      note.trim() || ({ cancel: 'Sinh viên rút yêu cầu.', confirm: 'Sinh viên xác nhận đã hoàn tất.' }[action] || '');
    await log(
      conn,
      t.id,
      user.id,
      eventAction,
      next,
      handlerName ? feedback + '\nNgười tiếp nhận: ' + handlerName : feedback
    );
    await conn.commit();
    return { status: 200, body: { message: 'Đã cập nhật yêu cầu hỗ trợ.' } };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}
