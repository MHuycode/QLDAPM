import { pool } from '../config/db.js';
import { listStudentStayHistory } from './residence.model.js';

export async function listHistoryStudents({ area, q, status, page, pageSize }) {
  const params = area === null ? [] : [area];
  const where = [];
  if (q) {
    where.push('(LOCATE(?,u.name)>0 OR LOCATE(?,u.student_code)>0)');
    params.push(q,q);
  }
  const counts = { active:'h.active_count',reserved:'h.reserved_count',ended:'h.ended_count' };
  if (status) where.push(counts[status]+'>0');
  const from = `FROM users u JOIN (
    SELECT s.student_id,COUNT(*) AS stay_count,MAX(s.id) AS latest_id,
      SUM(s.status='active') AS active_count,SUM(s.status='reserved') AS reserved_count,
      SUM(s.status='ended') AS ended_count
    FROM residence_stays s ${area === null ? '' : 'WHERE s.area_code=?'} GROUP BY s.student_id
    ) h ON h.student_id=u.id JOIN residence_stays latest ON latest.id=h.latest_id
    ${where.length ? 'WHERE '+where.join(' AND ') : ''}`;
  const [count] = await pool.execute('SELECT COUNT(*) AS total '+from,params);
  const [students] = await pool.execute(`SELECT u.id,u.name,u.student_code,u.deleted_at,
    h.stay_count,latest.room_code,latest.area_code,latest.status,
    DATE_FORMAT(latest.start_date,'%Y-%m-%d') AS start_date,
    DATE_FORMAT(latest.end_date,'%Y-%m-%d') AS end_date ${from}
    ORDER BY u.name,u.id LIMIT ? OFFSET ?`,[...params,pageSize,(page-1)*pageSize]);
  return { students,total:Number(count[0].total),page,pageSize };
}

export async function getHistoryStudent(studentId, area) {
  const [students] = await pool.execute(`SELECT u.id,u.name,u.student_code FROM users u
    WHERE u.id=? AND EXISTS (SELECT 1 FROM residence_stays s WHERE s.student_id=u.id${area === null ? '' : ' AND s.area_code=?'})`,
    area === null ? [studentId] : [studentId,area]);
  if (!students.length) return null;
  return { student:students[0],...await listStudentStayHistory(studentId,area) };
}

export async function historyAreas(area) {
  const [areas] = await pool.execute('SELECT code,name FROM areas'+(area === null ? '' : ' WHERE code=?')+' ORDER BY code',area === null ? [] : [area]);
  return areas;
}
