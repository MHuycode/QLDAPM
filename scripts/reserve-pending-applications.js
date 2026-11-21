import { pool } from '../src/config/db.js';

// One-time reconciliation for pending applications created before immediate holds.
export async function reservePendingApplications() {
  const [pending] = await pool.query(
    "SELECT id,student_id FROM housing_applications WHERE status='pending' AND held_bed_id IS NULL AND assigned_bed_id IS NULL ORDER BY created_at,id"
  );
  let held = 0,
    waitlisted = 0;
  const conn = await pool.getConnection();
  try {
    for (const row of pending) {
      try {
        await conn.beginTransaction();
        const [users] = await conn.execute('SELECT * FROM users WHERE id=? FOR UPDATE', [row.student_id]);
        const [apps] = await conn.execute('SELECT * FROM housing_applications WHERE id=? FOR UPDATE', [row.id]);
        const h = apps[0],
          u = users[0];
        if (!h || h.status !== 'pending' || h.held_bed_id || h.assigned_bed_id || !u) {
          await conn.rollback();
          continue;
        }
        const [existing] = await conn.execute('SELECT id FROM beds WHERE student_id=?', [u.id]);
        if (existing.length) {
          await conn.rollback();
          continue;
        }
        const [areas] = await conn.execute('SELECT active FROM areas WHERE code=? FOR UPDATE', [h.area_code]);
        const [rooms] = await conn.execute('SELECT * FROM rooms WHERE id=? FOR UPDATE', [h.room_id]);
        const room = rooms[0];
        if (!areas[0]?.active || !room || room.status !== 'available' || room.gender !== u.gender) {
          await conn.rollback();
          continue;
        }
        const [beds] = await conn.execute('SELECT * FROM beds WHERE room_id=? ORDER BY position FOR UPDATE', [room.id]);
        const bed =
          beds.filter(b => b.student_id !== null).length < room.capacity
            ? beds.find(b => b.student_id === null)
            : null;
        if (bed) {
          await conn.execute('UPDATE beds SET student_id=? WHERE id=?', [u.id, bed.id]);
          await conn.execute('UPDATE housing_applications SET held_bed_id=? WHERE id=?', [bed.id, h.id]);
        } else await conn.execute("UPDATE housing_applications SET status='waitlisted' WHERE id=?", [h.id]);
        await conn.execute(
          'INSERT INTO application_events(application_id,actor_id,action,status,note) VALUES(?,?,?,?,?)',
          [
            h.id,
            u.id,
            bed ? 'hold' : 'waitlist',
            bed ? 'pending' : 'waitlisted',
            bed
              ? 'Bổ sung giữ chỗ cho hồ sơ đang chờ xét duyệt theo quy trình mới.'
              : 'Phòng đã đầy, hồ sơ chờ chỗ trống theo quy trình mới.',
          ]
        );
        await conn.commit();
        if (bed) held++;
        else waitlisted++;
      } catch (e) {
        await conn.rollback();
        throw e;
      }
    }
  } finally {
    conn.release();
  }
  return { held, waitlisted };
}
