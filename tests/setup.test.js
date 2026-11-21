import test from 'node:test';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import fs from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {dbConfig,pool} from '../src/config/db.js';
import {backupDatabase} from '../scripts/backup-database.js';
const exec=promisify(execFile);

test('Thiết lập lần đầu đủ dữ liệu; chạy lại/đồng thời không ghi đè; sao lưu khôi phục được',async()=>{
 const db='ktx_setup_test_'+Date.now(),restored=db+'_restore';let backup;
 const conn=await mysql.createConnection({...dbConfig,multipleStatements:true});
 const run=async(script,args=[])=>exec(process.execPath,[script,...args],{env:{...process.env,DB_NAME:db},windowsHide:true,timeout:60000,maxBuffer:1000000});
 async function counts(){const [rows]=await conn.query('SELECT (SELECT COUNT(*) FROM users) AS users,(SELECT COUNT(*) FROM rooms) AS rooms,(SELECT COUNT(*) FROM beds) AS beds,(SELECT COUNT(*) FROM beds WHERE student_id IS NOT NULL) AS occupied,(SELECT COUNT(*) FROM residence_stays) AS stays,(SELECT COUNT(*) FROM housing_applications) AS applications');return rows[0];}
 try{
  await run('scripts/setup-db.js');await conn.query('USE `'+db+'`');
  const expected={users:106,rooms:50,beds:296,occupied:80,stays:80,applications:80};assert.deepEqual(await counts(),expected);
  const [roles]=await conn.query('SELECT role,COUNT(*) AS count FROM users GROUP BY role');assert.equal(roles.find(r=>r.role==='admin').count,1);assert.equal(roles.find(r=>r.role==='manager').count,5);assert.equal(roles.find(r=>r.role==='student').count,100);
  const [missing]=await conn.query("SELECT id FROM users WHERE role='student' AND (gender IS NULL OR school IS NULL OR student_code IS NULL)");assert.equal(missing.length,0);
  const [rooms]=await conn.query('SELECT r.area_code,r.capacity,COUNT(b.student_id) AS occupied FROM rooms r LEFT JOIN beds b ON b.room_id=r.id GROUP BY r.id');for(const area of ['Khu A','Khu B']){const rows=rooms.filter(r=>r.area_code===area);assert.equal(rows.length,25);assert.ok(rows.filter(r=>Number(r.occupied)===r.capacity).length>=3);assert.ok(rows.filter(r=>Number(r.occupied)===r.capacity-1).length>=2);}
  const [samples]=await conn.query("SELECT email,password_hash FROM users WHERE email IN ('admin@ktx.local','quanly@ktx.local','sinhvien@ktx.local')");assert.equal(samples.length,3);for(const u of samples)assert.ok(await bcrypt.compare('Ktx@2026!',u.password_hash));
  await Promise.all([run('scripts/setup-db.js'),run('scripts/seed-rooms.js')]);assert.deepEqual(await counts(),expected);
  const changedHash=await bcrypt.hash('Changed@2027',4);
  await conn.execute("UPDATE users SET name='Kept student',password_hash=?,school='Kept school' WHERE email='sinhvien@ktx.local'",[changedHash]);
  await conn.query("UPDATE users SET area='Khu B',is_active=0,deleted_at=NOW() WHERE email='quanly@ktx.local'");
  await conn.query("UPDATE rooms SET code='CUSTOM101',room_type='Custom room' WHERE area_code='Khu A' AND code='A101'");
  await Promise.all([run('scripts/setup-db.js'),run('scripts/setup-db.js')]);assert.deepEqual(await counts(),expected);
  const [kept]=await conn.query("SELECT name,password_hash,school FROM users WHERE email='sinhvien@ktx.local'");assert.equal(kept[0].name,'Kept student');assert.equal(kept[0].password_hash,changedHash);assert.equal(kept[0].school,'Kept school');
  const [manager]=await conn.query("SELECT area,is_active,deleted_at FROM users WHERE email='quanly@ktx.local'");assert.equal(manager[0].area,'Khu B');assert.equal(manager[0].is_active,0);assert.ok(manager[0].deleted_at);
  const [custom]=await conn.query("SELECT room_type FROM rooms WHERE code='CUSTOM101'");assert.equal(custom[0].room_type,'Custom room');
  await assert.rejects(run('scripts/reset-demo-data.js'));await assert.rejects(run('scripts/reset-demo-data.js',['--confirm-reset']));assert.deepEqual(await counts(),expected);
  const [tables]=await conn.query('SHOW TABLES');const names=tables.map(r=>Object.values(r)[0]);
  backup=await backupDatabase(conn,db,names);const sql=await fs.readFile(backup,'utf8');assert.ok(sql.includes('SET FOREIGN_KEY_CHECKS=0'));
  await conn.query('CREATE DATABASE `'+restored+'` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');await conn.query('USE `'+restored+'`');await conn.query(sql);assert.deepEqual(await counts(),expected);
  const [password]=await conn.query("SELECT password_hash FROM users WHERE email='sinhvien@ktx.local'");assert.equal(password[0].password_hash,changedHash);
 }finally{
  for(const name of [db,restored]){assert.ok(/^ktx_setup_test_\d+(?:_restore)?$/.test(name));await conn.query('DROP DATABASE IF EXISTS `'+name+'`');}
  await conn.end();await pool.end();if(backup)await fs.unlink(backup);
 }
});
