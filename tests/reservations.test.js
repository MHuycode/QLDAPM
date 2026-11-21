import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {pool} from '../src/config/db.js';
import {localDate} from '../src/models/application.model.js';
import {reservePendingApplications} from '../scripts/reserve-pending-applications.js';
const origin=process.env.TEST_ORIGIN||'http://localhost:3000';
async function api(path,method,body,cookie){const r=await fetch(origin+'/api'+path,{method,headers:{'Content-Type':'application/json',Cookie:cookie},...(body?{body:JSON.stringify(body)}:{})});return{status:r.status,data:await r.json()};}
test('Giữ chỗ từ lúc gửi: tranh chỗ cuối, từ chối/rút trả chỗ, duyệt không cộng trùng',async()=>{
 const tag=Date.now().toString(),area='Hold_'+tag,users=[],rooms=[];
 async function account(role){const [r]=await pool.execute("INSERT INTO users(name,email,student_code,password_hash,role,area,gender,school) VALUES(?,?,?,?,?,?,'male','Test school')",['Hold test',tag+users.length+'@hold.test',role==='student'?tag.slice(-10)+users.length:null,'not-a-login',role,role==='manager'?area:null]);users.push(r.insertId);const token=randomBytes(32).toString('hex');await pool.execute('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)',[createHash('sha256').update(token).digest('hex'),r.insertId,new Date(Date.now()+3600000)]);return{id:r.insertId,cookie:'ktx_session='+token};}
 const submit=(u,room)=>api('/student/applications','POST',{roomId:room,phone:'0912345678',arrivalDate:localDate(),durationMonths:6},u.cookie);
 let manager;
 const review=(id,action)=>api('/staff/applications/'+id+'/review','POST',{action,note:'Reservation test'},manager.cookie);
 const count=async id=>{const [rows]=await pool.execute('SELECT COUNT(student_id) AS occupied FROM beds WHERE room_id=?',[id]);return Number(rows[0].occupied);};
 try{
 await pool.execute('INSERT INTO areas(code,name) VALUES(?,?)',[area,area]);manager=await account('manager');const students=[await account('student'),await account('student'),await account('student')];
 for(const code of ['101','102']){const [r]=await pool.execute("INSERT INTO rooms(area_code,code,gender,room_type,capacity) VALUES(?,?,'male','Test room',1)",[area,code]);rooms.push(r.insertId);await pool.execute('INSERT INTO beds(room_id,position) VALUES(?,1)',[r.insertId]);}
 const race=await Promise.all(students.slice(0,2).map(u=>submit(u,rooms[0])));assert.ok(race.every(r=>r.status===201));assert.deepEqual(race.map(r=>r.data.status).sort(),['pending','waitlisted']);assert.equal(await count(rooms[0]),1);
 const winner=race.findIndex(r=>r.data.status==='pending'),loser=1-winner,heldId=race[winner].data.id;
 const [before]=await pool.execute('SELECT held_bed_id,assigned_bed_id FROM housing_applications WHERE id=?',[heldId]);assert.ok(before[0].held_bed_id);assert.equal(before[0].assigned_bed_id,null);
 const [notStaying]=await pool.execute('SELECT id FROM residence_stays WHERE application_id=?',[heldId]);assert.equal(notStaying.length,0);
 assert.equal((await review(heldId,'approve')).status,200);assert.equal(await count(rooms[0]),1);
 const [after]=await pool.execute('SELECT held_bed_id,assigned_bed_id FROM housing_applications WHERE id=?',[heldId]);assert.equal(after[0].held_bed_id,null);assert.equal(after[0].assigned_bed_id,before[0].held_bed_id);
 assert.equal((await review(heldId,'approve')).status,409);assert.equal(await count(rooms[0]),1);
 const waitId=race[loser].data.id;assert.equal((await api('/student/applications/'+waitId+'/cancel','POST',{},students[loser].cookie)).status,200);assert.equal(await count(rooms[0]),1);
 const other=students[2];let r=await submit(other,rooms[1]);assert.equal(await count(rooms[1]),1);assert.equal((await review(r.data.id,'reject')).status,200);assert.equal(await count(rooms[1]),0);
 r=await submit(other,rooms[1]);assert.equal(await count(rooms[1]),1);assert.equal((await api('/student/applications/'+r.data.id+'/cancel','POST',{},other.cookie)).status,200);assert.equal(await count(rooms[1]),0);
 r=await submit(other,rooms[1]);const id=r.data.id;
 // Simulate a legacy pending application and verify migration is idempotent.
 await pool.execute('UPDATE beds SET student_id=NULL WHERE student_id=?',[other.id]);
 await pool.execute('UPDATE housing_applications SET held_bed_id=NULL WHERE id=?',[id]);
 await reservePendingApplications();assert.equal(await count(rooms[1]),1);
 const [migrated]=await pool.execute('SELECT held_bed_id FROM housing_applications WHERE id=?',[id]);assert.ok(migrated[0].held_bed_id);
 await reservePendingApplications();assert.equal(await count(rooms[1]),1);
 const decisions=await Promise.all([review(id,'approve'),api('/student/applications/'+id+'/cancel','POST',{},other.cookie)]);assert.deepEqual(decisions.map(r=>r.status).sort(),[200,409]);
 const [final]=await pool.execute('SELECT status FROM housing_applications WHERE id=?',[id]);assert.equal(await count(rooms[1]),final[0].status==='approved'?1:0);
 const [stays]=await pool.execute('SELECT id FROM residence_stays WHERE application_id=?',[id]);assert.equal(stays.length,final[0].status==='approved'?1:0);
 }finally{for(const id of users)await pool.execute('DELETE FROM housing_applications WHERE student_id=?',[id]);for(const id of rooms){await pool.execute('UPDATE beds SET student_id=NULL WHERE room_id=?',[id]);await pool.execute('DELETE FROM rooms WHERE id=?',[id]);}for(const id of users)await pool.execute('DELETE FROM users WHERE id=?',[id]);await pool.execute('DELETE FROM areas WHERE code=?',[area]);await pool.end();}
});
