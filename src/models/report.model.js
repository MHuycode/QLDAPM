import { pool } from '../config/db.js';

// Current occupancy is a snapshot; activity counts use the records' creation dates.
export async function getSystemReport({ area, from, to, today }) {
  const conn = await pool.getConnection();
  try {
    await conn.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
    const [areas] = await conn.query('SELECT code,name,active FROM areas ORDER BY code');
    if (area && !areas.some(a => a.code === area)) {
      await conn.rollback();
      return null;
    }
    const [occupancy] = await conn.execute(`
      SELECT a.code,a.name,a.active,COUNT(r.id) AS rooms,
        COALESCE(SUM(r.capacity),0) AS capacity,
        COALESCE(SUM(b.occupied),0) AS occupied,
        COALESCE(SUM(CASE WHEN a.active=1 AND r.status='available'
          THEN GREATEST(r.capacity-COALESCE(b.occupied,0),0) ELSE 0 END),0) AS available,
        COALESCE(SUM(r.status='available'),0) AS open_rooms,
        COALESCE(SUM(r.status='maintenance'),0) AS maintenance_rooms,
        COALESCE(SUM(r.status='closed'),0) AS closed_rooms,
        COALESCE(SUM(CASE WHEN r.id IS NOT NULL AND b.occupied>=r.capacity THEN 1 ELSE 0 END),0) AS full_rooms
      FROM areas a LEFT JOIN rooms r ON r.area_code=a.code
      LEFT JOIN (SELECT room_id,COUNT(student_id) AS occupied FROM beds GROUP BY room_id) b ON b.room_id=r.id
      ${area ? 'WHERE a.code=?' : ''} GROUP BY a.code,a.name,a.active ORDER BY a.code`, area ? [area] : []);
    const roomKeys = ['rooms','capacity','occupied','available','open_rooms','maintenance_rooms','closed_rooms','full_rooms'];
    for (const row of occupancy) {
      for (const key of roomKeys) row[key] = Number(row[key]);
      row.utilization = row.capacity ? Math.round(row.occupied / row.capacity * 1000) / 10 : 0;
    }
    const housing = Object.fromEntries(roomKeys.map(key => [key, occupancy.reduce((n,r) => n+r[key],0)]));
    housing.utilization = housing.capacity ? Math.round(housing.occupied / housing.capacity * 1000) / 10 : 0;
    const [stayRows] = await conn.execute(`SELECT status,COUNT(*) AS total,
      SUM(status='active' AND end_date<?) AS overdue,
      SUM(status='active' AND end_date>=? AND end_date<=DATE_ADD(?,INTERVAL 30 DAY)) AS expiring
      FROM residence_stays ${area ? 'WHERE area_code=?' : ''} GROUP BY status`,
      [today,today,today,...(area ? [area] : [])]);
    const residence = { active:0,reserved:0,ended:0,overdue:0,expiring:0 };
    for (const row of stayRows) {
      residence[row.status] = Number(row.total);
      residence.overdue += Number(row.overdue);
      residence.expiring += Number(row.expiring);
    }
    const activity = {};
    const monthly = new Map();
    for (let month=from.slice(0,7); month<=to.slice(0,7);) {
      monthly.set(month,{month,applications:0,stayRequests:0,support:0});
      const [year,m] = month.split('-').map(Number);
      month = m===12 ? `${year+1}-01` : `${year}-${String(m+1).padStart(2,'0')}`;
    }
    // Only fixed internal table names are interpolated; all filters are parameters.
    for (const [key,table] of [['applications','housing_applications'],['stayRequests','stay_requests'],['support','support_tickets']]) {
      const where = `created_at>=? AND created_at<DATE_ADD(?,INTERVAL 1 DAY)${area ? ' AND area_code=?' : ''}`;
      const params = [from,to,...(area ? [area] : [])];
      const [statuses] = await conn.execute(`SELECT status,COUNT(*) AS total FROM ${table} WHERE ${where} GROUP BY status`,params);
      activity[key] = { total:statuses.reduce((n,r)=>n+Number(r.total),0),statuses:Object.fromEntries(statuses.map(r=>[r.status,Number(r.total)])) };
      const [trend] = await conn.execute(`SELECT DATE_FORMAT(created_at,'%Y-%m') AS month,COUNT(*) AS total FROM ${table} WHERE ${where} GROUP BY month ORDER BY month`,params);
      for (const row of trend) monthly.get(row.month)[key] = Number(row.total);
    }
    const [kinds] = await conn.execute(`SELECT kind,status,COUNT(*) AS total FROM stay_requests
      WHERE created_at>=? AND created_at<DATE_ADD(?,INTERVAL 1 DAY)${area ? ' AND area_code=?' : ''} GROUP BY kind,status`,[from,to,...(area ? [area] : [])]);
    activity.stayRequests.kinds = ['transfer','renew','checkout'].map(kind => ({kind,total:0,pending:0,approved:0,rejected:0,cancelled:0}));
    for (const row of kinds) {
      const item = activity.stayRequests.kinds.find(k=>k.kind===row.kind);
      item[row.status] = Number(row.total); item.total += Number(row.total);
    }
    await conn.commit();
    return { filters:{area,from,to},today,generatedAt:new Date().toISOString(),areas,housing,occupancy,residence,activity,monthly:[...monthly.values()] };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally { conn.release(); }
}
