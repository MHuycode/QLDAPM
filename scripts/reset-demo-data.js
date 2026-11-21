import { pool, database } from '../src/config/db.js';
import { withSetupLock, createSchema } from './setup-db.js';
import { seedDemoData } from './demo-data.js';
import { backupDatabase } from './backup-database.js';

const order=['application_hidden','stay_hidden','support_hidden','stay_request_hidden','stay_requests','support_events','support_tickets','residence_events','residence_stays','application_events','housing_applications','manager_requests','sessions','beds','rooms','areas','users'];
try {
  if(process.argv[2]!=='--confirm-reset'||database!=='ktx_connect')throw Error('Lệnh này xóa toàn bộ dữ liệu. Chỉ chạy trên ktx_connect với --confirm-reset.');
  const result=await withSetupLock(async conn=>{
    await createSchema();
    const [tables]=await conn.query('SHOW TABLES');const names=tables.map(r=>Object.values(r)[0]);
    if(names.length!==order.length||names.some(n=>!order.includes(n)))throw Error('Schema khác dự kiến; dừng trước khi xóa dữ liệu.');
    await conn.beginTransaction();
    try {
      const backup=await backupDatabase(conn,database,names);
      for(const table of order)await conn.query('DELETE FROM `'+table+'`');
      const seeded=await seedDemoData(conn);await conn.commit();return{backup,summary:seeded.summary};
    } catch(error) {await conn.rollback();throw error;}
  });
  console.log('Đã tạo lại bộ dữ liệu ban đầu. Bản sao lưu:',result.backup);console.table([result.summary]);
} catch(error) {
  console.error('Tạo lại dữ liệu thất bại:',error.code||error.message);process.exitCode=1;
} finally {
  await pool.end();
}
