import { ensureAccountSchema } from '../src/models/account.model.js';
import { reservePendingApplications } from './reserve-pending-applications.js';
import mysql from 'mysql2/promise';
import { dbConfig, database, pool } from '../src/config/db.js';
import { ensureHousingSchema } from '../src/models/housing.model.js';
import { ensureApplicationSchema } from '../src/models/application.model.js';
import { ensureReviewSchema } from '../src/models/review.model.js';
import { ensureResidenceSchema } from '../src/models/residence.model.js';
import { ensureSupportSchema } from '../src/models/support.model.js';
import { ensureStayRequestSchema } from '../src/models/stay-request.model.js';
import { ensureRequestVisibilitySchema } from '../src/models/request-visibility.model.js';

import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { seedDemoData, ensureStartupAccounts } from './demo-data.js';

export async function withSetupLock(operation) {
  const conn=await mysql.createConnection(dbConfig);
  const key='ktx-setup:'+createHash('sha256').update(database).digest('hex').slice(0,40);let locked=false;
  try {
    const [locks]=await conn.execute('SELECT GET_LOCK(?,60) AS acquired',[key]);
    if(locks[0].acquired!==1)throw Error('Một tiến trình đang thiết lập CSDL. Hãy chờ rồi thử lại.');
    locked=true;
    await conn.query('CREATE DATABASE IF NOT EXISTS `'+database+'` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    await conn.query('USE `'+database+'`');
    return await operation(conn);
  } finally {
    try{if(locked)await conn.execute('SELECT RELEASE_LOCK(?)',[key]);}finally{await conn.end();}
  }
}

export async function createSchema() {
await pool.query(`CREATE TABLE IF NOT EXISTS users (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL,
 email VARCHAR(190) NOT NULL UNIQUE, student_code VARCHAR(20) UNIQUE,
 password_hash VARCHAR(255) NOT NULL, role ENUM('student','manager','admin') NOT NULL DEFAULT 'student',
 phone VARCHAR(20) NOT NULL DEFAULT '', area VARCHAR(30), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
)`);
await pool.query(`CREATE TABLE IF NOT EXISTS sessions (token_hash CHAR(64) PRIMARY KEY,user_id INT UNSIGNED NOT NULL,expires_at DATETIME NOT NULL,FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE)`);
await ensureAccountSchema();
await ensureHousingSchema();
await ensureApplicationSchema();
await ensureReviewSchema();
await ensureResidenceSchema();
await ensureSupportSchema();
await ensureStayRequestSchema();
await ensureRequestVisibilitySchema();
await pool.query(`CREATE TABLE IF NOT EXISTS manager_requests (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL,
 email VARCHAR(190) NOT NULL UNIQUE, password_hash VARCHAR(255),
 status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
 area VARCHAR(30), reviewed_by INT UNSIGNED, reviewed_at DATETIME,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
)`);
for (const table of ['users', 'manager_requests']) {
  const [columns] = await pool.query(`SHOW COLUMNS FROM ${table} LIKE 'gender'`);
  if (!columns.length) await pool.query(`ALTER TABLE ${table} ADD COLUMN gender ENUM('male','female') NULL`);
}
const [schoolColumns] = await pool.query("SHOW COLUMNS FROM users LIKE 'school'");
if (!schoolColumns.length) await pool.query('ALTER TABLE users ADD COLUMN school VARCHAR(100) NULL');

}

export async function setupDatabase() {
 return withSetupLock(async conn=>{
  await createSchema();
  const holds=await reservePendingApplications();
  await conn.beginTransaction();
  try{
   const [rows]=await conn.query('SELECT (SELECT COUNT(*) FROM users) AS users,(SELECT COUNT(*) FROM rooms) AS rooms,(SELECT COUNT(*) FROM beds) AS beds,(SELECT COUNT(*) FROM housing_applications) AS applications,(SELECT COUNT(*) FROM residence_stays) AS stays');
   const fresh=Object.values(rows[0]).every(n=>Number(n)===0);
   let seeded=null,accountsCreated=0;
   if(fresh)seeded=await seedDemoData(conn);else accountsCreated=await ensureStartupAccounts(conn);
   const [summary]=await conn.query('SELECT (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL) AS accounts,(SELECT COUNT(*) FROM rooms) AS rooms,(SELECT COUNT(*) FROM beds) AS beds,(SELECT COUNT(*) FROM beds WHERE student_id IS NOT NULL) AS occupied');
   await conn.commit();return{fresh,seeded:Boolean(seeded),accountsCreated,holds,summary:summary[0]};
  }catch(error){await conn.rollback();throw error;}
 });
}

export function printSetupResult(result) {
 console.log('Đã thiết lập CSDL '+database+'.');
 console.log(result.seeded?'Đã tạo dữ liệu ban đầu: 1 admin, 5 quản lý, 100 sinh viên, 50 phòng và 80 lưu trú.':'Đã cập nhật cấu trúc; giữ nguyên dữ liệu và mật khẩu hiện có.');
 if(result.accountsCreated)console.log('Đã bổ sung '+result.accountsCreated+' tài khoản khởi tạo còn thiếu.');
 if(result.holds.held||result.holds.waitlisted)console.log('Đã cập nhật hồ sơ chờ:',result.holds);
 console.table([result.summary]);
 if(result.seeded||result.accountsCreated)console.log('Tài khoản mẫu: admin@ktx.local / quanly@ktx.local / sinhvien@ktx.local. Mật khẩu ban đầu: Ktx@2026!');
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 try{printSetupResult(await setupDatabase());}catch(error){console.error('Thiết lập CSDL thất bại:',error.code||error.message);process.exitCode=1;}finally{await pool.end();}
}
