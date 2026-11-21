import { pool } from '../src/config/db.js';
import { setupDatabase, printSetupResult, withSetupLock } from './setup-db.js';
import { seedRooms } from './demo-data.js';

// Kept for compatibility: a fresh installation also gets the complete startup dataset.
try {
  printSetupResult(await setupDatabase());
  const result=await withSetupLock(async conn=>{
    await conn.beginTransaction();
    try{const seeded=await seedRooms(conn);await conn.commit();return seeded;}catch(error){await conn.rollback();throw error;}
  });
  console.log(`Đã bổ sung ${result.created} phòng và ${result.beds} chỗ; giữ nguyên ${result.skipped} phòng đã tồn tại.`);
} catch(error) {
  console.error('Bổ sung phòng thất bại:',error.code||error.message);process.exitCode=1;
} finally {
  await pool.end();
}
