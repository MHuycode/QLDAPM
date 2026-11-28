import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes,createHash } from 'node:crypto';
import { pool } from '../src/config/db.js';
const origin=process.env.TEST_ORIGIN||'http://localhost:3000';
async function get(path,actor){
 const r=await fetch(origin+'/api'+path,{headers:actor?{Cookie:actor.cookie}:{}});
 return {status:r.status,data:await r.json()};
}

test('Tra cứu lịch sử: danh sách, bộ lọc, phân trang, hồ sơ ẩn và giới hạn khu ở mọi API',async()=>{
 const stamp=Date.now().toString(),area='HistA_'+stamp,other='HistB_'+stamp;const users=[],apps=[];
 async function account(role,name,zone=null){
  const n=users.length;
  const [r]=await pool.execute("INSERT INTO users(name,email,student_code,password_hash,role,area) VALUES(?,?,?,'not-a-login',?,?)",[name,'history-'+stamp+'-'+n+'@example.com',role==='student'?stamp+n:null,role,zone]);users.push(r.insertId);
  const token=randomBytes(32).toString('hex');
  await pool.execute('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)',[createHash('sha256').update(token).digest('hex'),r.insertId,new Date(Date.now()+3600000)]);
  return {id:r.insertId,cookie:'ktx_session='+token};
 }
 async function stay(student,zone,status,room){
  const [app]=await pool.execute(`INSERT INTO housing_applications(student_id,area_code,room_code,room_type,student_name,student_code,gender,phone,school,arrival_date,duration_months,status)
   SELECT id,?,?,'Test',name,student_code,'male','','Test school','2026-01-01',6,? FROM users WHERE id=?`,[zone,room,status==='ended'?'completed':'approved',student.id]);apps.push(app.insertId);
  const [s]=await pool.execute("INSERT INTO residence_stays(application_id,student_id,area_code,room_code,position,room_type,status,start_date,end_date) VALUES(?,?,?,?,1,'Test',?,'2026-01-01','2026-07-01')",[app.insertId,student.id,zone,room,status]);
  await pool.execute("INSERT INTO residence_events(stay_id,action,note,details) VALUES(?,'checkin',?,?)",[s.insertId,'Note '+zone,'Nhận phòng '+room]);
  return s.insertId;
 }
 try{
  await pool.execute('INSERT INTO areas(code,name) VALUES(?,?),(?,?)',[area,area,other,other]);
  const admin=await account('admin','History admin'),manager=await account('manager','History manager',area),outsider=await account('manager','History outsider',other);
  const student=await account('student','History '+stamp+' owner'),b=await account('student','History '+stamp+' other'),c=await account('student','History '+stamp+' reserved');
  const hidden=await stay(student,area,'ended','A101');await stay(student,other,'ended','B101');await stay(student,area,'active','A102');await stay(b,other,'active','B102');await stay(c,area,'reserved','A103');
  for(const actor of [student,manager,admin])await pool.execute('INSERT INTO stay_hidden(stay_id,user_id) VALUES(?,?)',[hidden,actor.id]);
  const base='/staff/stay-history/students',query='?q='+stamp;
  assert.equal((await get(base)).status,401);assert.equal((await get(base,student)).status,403);assert.equal((await get(base+'/'+student.id,student)).status,403);
  let r=await get(base+query,admin);assert.equal(r.status,200);assert.equal(r.data.total,3);assert.equal(r.data.students.length,3);
  assert.equal(r.data.students.find(s=>s.id===student.id).stay_count,3);
  r=await get(base+query,manager);assert.equal(r.data.total,2);assert.equal(r.data.students.find(s=>s.id===student.id).stay_count,2);assert.deepEqual(r.data.areas.map(a=>a.code),[area]);
  assert.equal((await get(base+query+'&area='+encodeURIComponent(other),manager)).status,403);
  assert.equal((await get(base+query+'&area='+encodeURIComponent(other),admin)).data.total,2);
  assert.deepEqual((await get(base+query+'&status=ended',manager)).data.students.map(s=>s.id),[student.id]);
  assert.deepEqual((await get(base+query+'&status=reserved',admin)).data.students.map(s=>s.id),[c.id]);
  const [code]=await pool.execute('SELECT student_code FROM users WHERE id=?',[student.id]);
  assert.deepEqual((await get(base+'?q='+code[0].student_code,manager)).data.students.map(s=>s.id),[student.id]);
  r=await get(base+'/'+student.id,manager);assert.equal(r.status,200);assert.equal(r.data.stays.length,2);assert.ok(r.data.stays.some(s=>s.id===hidden));assert.ok(r.data.stays.every(s=>s.area_code===area));assert.ok(r.data.events.every(e=>e.note==='Note '+area));
  assert.equal((await get(base+'/'+student.id,admin)).data.stays.length,3);
  assert.equal((await get(base+'/'+student.id,outsider)).data.stays.length,1);
  assert.equal((await get(base+'/'+b.id,manager)).status,404);
  assert.equal((await get('/student/stays/history',student)).data.stays.length,3);
  await pool.execute('UPDATE users SET deleted_at=NOW(),is_active=0 WHERE id=?',[c.id]);
  assert.ok((await get(base+query,admin)).data.students.find(s=>s.id===c.id).deleted_at);
  for(const bad of ['status=unknown','page=0','page=-1','page=abc','area=A&area=B'])assert.equal((await get(base+'?'+bad,admin)).status,400);
  assert.equal((await get(base+'/abc',admin)).status,400);assert.equal((await get(base+'/4294967295',admin)).status,404);
  assert.equal((await get(base+'?q='+encodeURIComponent("' OR 1=1 --"),admin)).data.total,0);
  for(let i=0;i<21;i++){const u=await account('student','Paging '+stamp+' '+String(i).padStart(2,'0'));await stay(u,area,'ended','P'+i);}
  const page1=(await get(base+'?q=Paging%20'+stamp,manager)).data,page2=(await get(base+'?q=Paging%20'+stamp+'&page=2',manager)).data;
  assert.equal(page1.total,21);assert.equal(page1.students.length,20);assert.equal(page2.students.length,1);
  assert.ok(!page1.students.some(s=>s.id===page2.students[0].id));
 }finally{
  for(const id of apps)await pool.execute('DELETE FROM housing_applications WHERE id=?',[id]);
  for(const id of users)await pool.execute('DELETE FROM users WHERE id=?',[id]);
  await pool.execute('DELETE FROM areas WHERE code IN (?,?)',[area,other]);await pool.end();
 }
});
