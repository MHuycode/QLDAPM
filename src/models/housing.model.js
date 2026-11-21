import { pool } from '../config/db.js';

export async function ensureHousingSchema() {
  await pool.query(`CREATE TABLE IF NOT EXISTS areas (
 code VARCHAR(30) PRIMARY KEY, name VARCHAR(100) NOT NULL, address VARCHAR(255) NOT NULL DEFAULT '',
 active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
 )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS rooms (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, area_code VARCHAR(30) NOT NULL,
 code VARCHAR(30) NOT NULL, gender ENUM('male','female') NOT NULL,
 room_type VARCHAR(80) NOT NULL, capacity INT UNSIGNED NOT NULL,
 status ENUM('available','maintenance','closed') NOT NULL DEFAULT 'available',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY room_area_code(area_code,code), FOREIGN KEY(area_code) REFERENCES areas(code)
 )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS beds (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, room_id INT UNSIGNED NOT NULL,
 position INT UNSIGNED NOT NULL, student_id INT UNSIGNED NULL,
 UNIQUE KEY bed_position(room_id,position), UNIQUE KEY bed_student(student_id),
 FOREIGN KEY(room_id) REFERENCES rooms(id) ON DELETE CASCADE,
 FOREIGN KEY(student_id) REFERENCES users(id)
 )`);
  await pool.query("INSERT IGNORE INTO areas(code,name,address) VALUES('Khu A','Khu ký túc xá A',''),('Khu B','Khu ký túc xá B','')");
}

export async function listPublicAreas() {
  const [areas] = await pool.query('SELECT code,name FROM areas WHERE active=1 ORDER BY code');
  return areas;
}

export async function listStaffAreas(user) {
  const [areas] = await pool.execute(
    `SELECT a.*,(SELECT COUNT(*) FROM rooms r WHERE r.area_code=a.code) AS room_count FROM areas a ${user.role === 'manager' ? 'WHERE a.code=?' : ''} ORDER BY a.code`,
    user.role === 'manager' ? [user.area] : []
  );
  return areas;
}

export async function createArea({ code, name, address, active }) {
  await pool.execute('INSERT INTO areas(code,name,address,active) VALUES(?,?,?,?)', [
    code.trim(),
    name.trim(),
    address.trim(),
    active,
  ]);
}

export async function updateArea(data) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [areas] = await conn.execute('SELECT * FROM areas WHERE code=? FOR UPDATE', [data.code]);
    if (!areas.length) {
      await conn.rollback();
      return { status: 404, body: { message: 'Khu không tồn tại.' } };
    }
    if (!data.active) {
      const [occupied] = await conn.execute(
        'SELECT b.id FROM beds b JOIN rooms r ON r.id=b.room_id WHERE r.area_code=? AND b.student_id IS NOT NULL LIMIT 1',
        [data.code]
      );
      if (occupied.length) {
        await conn.rollback();
        return { status: 409, body: { message: 'Không thể ngừng hoạt động khu đang có sinh viên.' } };
      }
    }
    await conn.execute('UPDATE areas SET name=?,address=?,active=? WHERE code=?', [
      data.name.trim(),
      data.address.trim(),
      data.active,
      data.code,
    ]);
    await conn.commit();
    return { status: 200, body: { message: 'Đã cập nhật khu ký túc xá.' } };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

export async function listRooms(where, params) {
  const [rooms] = await pool.execute(
    `SELECT r.*,a.name AS area_name,a.active AS area_active,COUNT(b.id) AS bed_count,COUNT(b.student_id) AS occupied FROM rooms r JOIN areas a ON a.code=r.area_code LEFT JOIN beds b ON b.room_id=r.id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} GROUP BY r.id ORDER BY r.area_code,r.code`,
    params
  );
  return rooms.map(r => ({
    ...r,
    vacant: r.capacity - Number(r.occupied),
    available: r.status === 'available' && r.area_active ? r.capacity - Number(r.occupied) : 0,
  }));
}

export async function findRoomById(roomId) {
  const [rooms] = await pool.execute(
    'SELECT r.id,r.code,r.area_code,r.capacity,a.name AS area_name FROM rooms r JOIN areas a ON a.code=r.area_code WHERE r.id=?',
    [roomId]
  );
  return rooms[0] || null;
}

export async function listRoomStudents(roomId) {
  const [students] = await pool.execute(
    `SELECT u.id,u.name,u.student_code,u.email,u.school,h.phone,DATE_FORMAT(s.start_date,'%Y-%m-%d') AS start_date,DATE_FORMAT(s.end_date,'%Y-%m-%d') AS end_date
   FROM beds b JOIN residence_stays s ON s.bed_id=b.id AND s.student_id=b.student_id AND s.status='active'
   JOIN users u ON u.id=s.student_id JOIN housing_applications h ON h.id=s.application_id
   WHERE b.room_id=? ORDER BY u.name,u.id`,
    [roomId]
  );
  return students;
}

export async function saveRoomInDb(user, id, b, canAccess) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [areas] = await conn.execute('SELECT * FROM areas WHERE code=? FOR UPDATE', [b.areaCode]);
    if (!areas.length) {
      await conn.rollback();
      return { status: 400, body: { message: 'Khu không tồn tại.' } };
    }
    let existing = null;
    let occupied = 0;
    if (id) {
      const [rows] = await conn.execute('SELECT * FROM rooms WHERE id=? FOR UPDATE', [id]);
      existing = rows[0];
      if (!existing) {
        await conn.rollback();
        return { status: 404, body: { message: 'Phòng không tồn tại.' } };
      }
      if (!canAccess(user, existing.area_code)) {
        await conn.rollback();
        return { status: 403, body: { message: 'Bạn không có quyền sửa phòng này.' } };
      }
      if (existing.area_code !== b.areaCode) {
        await conn.rollback();
        return { status: 400, body: { message: 'Không thể đổi khu của phòng đã tạo.' } };
      }
      const [beds] = await conn.execute('SELECT * FROM beds WHERE room_id=? FOR UPDATE', [id]);
      occupied = beds.filter(x => x.student_id !== null).length;
      if (
        b.capacity < occupied ||
        (occupied && (b.gender !== existing.gender || b.roomType.trim() !== existing.room_type || b.status !== 'available'))
      ) {
        await conn.rollback();
        return {
          status: 409,
          body: {
            message: 'Phòng đang có người: không giảm sức chứa dưới số người ở, đổi giới tính/loại phòng hoặc đóng/bảo trì phòng.',
          },
        };
      }
    }
    if (!areas[0].active && (!existing || b.status === 'available')) {
      await conn.rollback();
      return { status: 409, body: { message: 'Khu đang ngừng hoạt động. Không thể tạo hoặc mở phòng sử dụng.' } };
    }
    let roomId = id;
    if (existing) {
      await conn.execute('UPDATE rooms SET code=?,gender=?,room_type=?,capacity=?,status=? WHERE id=?', [
        b.code,
        b.gender,
        b.roomType.trim(),
        b.capacity,
        b.status,
        id,
      ]);
      if (b.capacity < existing.capacity) {
        const removeCount = existing.capacity - b.capacity;
        const [empty] = await conn.execute(
          'SELECT id FROM beds WHERE room_id=? AND student_id IS NULL ORDER BY position DESC LIMIT ?',
          [id, removeCount]
        );
        if (empty.length !== removeCount) throw Error('Invalid bed count');
        for (const bed of empty) await conn.execute('DELETE FROM beds WHERE id=?', [bed.id]);
      }
    } else {
      const [result] = await conn.execute(
        'INSERT INTO rooms(area_code,code,gender,room_type,capacity,status) VALUES(?,?,?,?,?,?)',
        [b.areaCode, b.code, b.gender, b.roomType.trim(), b.capacity, b.status]
      );
      roomId = result.insertId;
    }
    if (!existing || b.capacity > existing.capacity) {
      const [positions] = await conn.execute('SELECT position FROM beds WHERE room_id=?', [roomId]);
      const used = new Set(positions.map(x => x.position));
      let missing = b.capacity - used.size;
      for (let position = 1; missing > 0; position++) {
        if (!used.has(position)) {
          await conn.execute('INSERT INTO beds(room_id,position) VALUES(?,?)', [roomId, position]);
          missing--;
        }
      }
    }
    await conn.commit();
    return {
      status: existing ? 200 : 201,
      body: { message: existing ? 'Đã cập nhật phòng.' : 'Đã tạo phòng và các chỗ ở.', id: Number(roomId) },
    };
  } catch (e) {
    await conn.rollback();
    if (e.code === 'ER_DUP_ENTRY') {
      return { status: 409, body: { message: 'Mã phòng đã tồn tại trong khu này.' } };
    }
    throw e;
  } finally {
    conn.release();
  }
}

export async function deleteRoomInDb(user, id, canAccess) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute('SELECT * FROM rooms WHERE id=? FOR UPDATE', [id]);
    if (!rows.length) {
      await conn.rollback();
      return { status: 404, body: { message: 'Phòng không tồn tại.' } };
    }
    if (!canAccess(user, rows[0].area_code)) {
      await conn.rollback();
      return { status: 403, body: { message: 'Bạn không có quyền xóa phòng này.' } };
    }
    const [beds] = await conn.execute('SELECT * FROM beds WHERE room_id=? FOR UPDATE', [id]);
    if (beds.some(x => x.student_id !== null)) {
      await conn.rollback();
      return { status: 409, body: { message: 'Không thể xóa phòng đang có sinh viên.' } };
    }
    await conn.execute('DELETE FROM rooms WHERE id=?', [id]);
    await conn.commit();
    return { status: 200, body: { message: 'Đã xóa phòng trống.' } };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}
