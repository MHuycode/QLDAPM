import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes,createHash} from 'node:crypto';
import {pool} from '../src/config/db.js';import {localDate} from '../src/models/application.model.js';
const origin=process.env.TEST_ORIGIN||'http://localhost:3000';
async function api(path,method='GET',body,cookie){const r=await fetch(origin+'/api'+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});return{status:r.status,data:await r.json()};}
test('Sinh viên đăng kí chỗ ở, điều kiện, bảo mật hồ sơ và giữ chỗ ngay',async()=>{
 const stamp=Date.now().toString(),area='Apply_'+stamp;const users=[],roomIds=[];
 async function account(role){const [u]=await pool.execute('INSERT INTO users(name,email,student_code,password_hash,role) VALUES(?,?,?,?,?)',['Test applications',role+stamp+users.length+'@example.com',role==='student'?stamp.slice(-10)+users.length:null,'not-a-login',role]);users.push(u.insertId);const token=randomBytes(32).toString('hex');await pool.execute('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)',[createHash('sha256').update(token).digest('hex'),u.insertId,new Date(Date.now()+3600000)]);return{id:u.insertId,cookie:'ktx_session='+token};}
 try{
 const s1=await account('student'),s2=await account('student'),manager=await account('manager');
 await pool.execute('INSERT INTO areas(code,name,active) VALUES(?,?,1)',[area,'Khu test hồ sơ']);
 for(const [code,gender,status] of [['101','male','available'],['102','female','available'],['103','male','maintenance']]){const [r]=await pool.execute('INSERT INTO rooms(area_code,code,gender,room_type,capacity,status) VALUES(?,?,?,?,1,?)',[area,code,gender,'Tiêu chuẩn',status]);roomIds.push(r.insertId);await pool.execute('INSERT INTO beds(room_id,position) VALUES(?,1)',[r.insertId]);}
 await pool.execute("UPDATE users SET gender='male',school='Test school' WHERE id IN (?,?)",[s1.id,s2.id]);
 const body={roomId:roomIds[0],gender:'male',phone:'0912345678',school:'Trường kiểm thử',arrivalDate:localDate(),durationMonths:6,notes:'Gần khu học tập'};
 assert.equal((await api('/student/rooms')).status,401);assert.equal((await api('/student/rooms','GET',null,manager.cookie)).status,403);
 let rooms=(await api('/student/rooms?area='+area,'GET',null,s1.cookie)).data.rooms;assert.equal(rooms.length,2);assert.ok(rooms.every(r=>!('student_id' in r)));assert.equal((await api('/student/rooms?area='+area+'&gender=female','GET',null,s1.cookie)).data.rooms.length,1);
 assert.equal((await api('/student/applications','POST',{...body,arrivalDate:'2026-02-30'},s1.cookie)).status,400);
 assert.equal((await api('/student/applications','POST',{...body,durationMonths:0},s1.cookie)).status,400);
 assert.equal((await api('/student/applications','POST',{...body,roomId:roomIds[1],gender:'female'},s1.cookie)).status,400);
 assert.equal((await api('/student/applications','POST',{...body,roomId:roomIds[2]},s1.cookie)).status,409);
 await pool.execute('UPDATE users SET school=NULL WHERE id=?',[s1.id]);assert.equal((await api('/student/applications','POST',body,s1.cookie)).status,409);
 assert.equal((await api('/me','PATCH',{name:'Test applications',phone:'',school:'Test school'},s1.cookie)).status,200);
 await pool.execute('UPDATE users SET gender=NULL WHERE id=?',[s1.id]);assert.equal((await api('/student/applications','POST',body,s1.cookie)).status,409);
 assert.equal((await api('/me','PATCH',{name:'Test applications',phone:'',gender:'male'},s1.cookie)).status,200);
 assert.equal((await api('/me','PATCH',{name:'Test applications',phone:'',gender:'female'},s1.cookie)).status,400);
 await pool.execute('UPDATE users SET eligible=0 WHERE id=?',[s1.id]);
 assert.equal((await api('/student/applications','POST',body,s1.cookie)).status,403);
 await pool.execute('UPDATE users SET eligible=1 WHERE id=?',[s1.id]);
 await pool.execute('UPDATE areas SET active=0 WHERE code=?',[area]);assert.equal((await api('/student/applications','POST',body,s1.cookie)).status,400);await pool.execute('UPDATE areas SET active=1 WHERE code=?',[area]);
 const results=await Promise.all([1,2].map(()=>api('/student/applications','POST',{...body,gender:'female',studentId:s2.id,status:'approved'},s1.cookie)));assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
 const application=results.find(r=>r.status===201).data.id;
 assert.equal((await api('/student/applications/'+application+'/list-entry','DELETE',null,s1.cookie)).status,409);
 const [saved]=await pool.execute('SELECT * FROM housing_applications WHERE id=?',[application]);assert.equal(saved[0].student_id,s1.id);assert.equal(saved[0].status,'pending');assert.equal(saved[0].gender,'male');assert.equal(saved[0].school,'Test school');
 const overview=await api('/dashboard','GET',null,s1.cookie);assert.equal(overview.data.residence.latest.id,application);assert.equal(overview.data.residence.assigned,false);
 assert.equal((await api('/student/applications','GET',null,s1.cookie)).data.applications.length,1);assert.equal((await api('/student/applications','GET',null,s2.cookie)).data.applications.length,0);
 assert.equal((await api('/student/applications/'+application+'/cancel','POST',{},s2.cookie)).status,409);
 let [beds]=await pool.execute('SELECT student_id FROM beds WHERE room_id=?',[roomIds[0]]);assert.equal(beds[0].student_id,s1.id);assert.ok(saved[0].held_bed_id);assert.equal((await api('/student/rooms?area='+area,'GET',null,s1.cookie)).data.rooms.find(r=>r.id===roomIds[0]).available,0);
 assert.equal((await api('/student/applications/'+application+'/cancel','POST',{},s1.cookie)).status,200);assert.equal((await api('/student/applications/'+application+'/cancel','POST',{},s1.cookie)).status,409);
 assert.equal((await api('/student/applications/'+application+'/list-entry','DELETE',null,s1.cookie)).status,200);
 assert.ok(!(await api('/student/applications','GET',null,s1.cookie)).data.applications.some(a=>a.id===application));
 const [released]=await pool.execute('SELECT student_id FROM beds WHERE room_id=?',[roomIds[0]]);assert.equal(released[0].student_id,null);
 // Full rooms enter the waitlist without taking another student's bed.
 await pool.execute('UPDATE beds SET student_id=? WHERE room_id=?',[s2.id,roomIds[0]]);
 assert.equal((await api('/student/applications','POST',body,s2.cookie)).status,409);
 let r=await api('/student/applications','POST',body,s1.cookie);assert.equal(r.status,201);const second=r.data.id;assert.equal(r.data.status,'waitlisted');
 [beds]=await pool.execute('SELECT student_id FROM beds WHERE room_id=?',[roomIds[0]]);assert.equal(beds[0].student_id,s2.id);
 await pool.execute("UPDATE housing_applications SET status='approved' WHERE id=?",[second]);assert.equal((await api('/student/applications/'+second+'/cancel','POST',{},s1.cookie)).status,409);
 assert.equal((await api('/student/applications/'+second+'/list-entry','DELETE',null,s1.cookie)).status,200);
 const hidden=await api('/student/applications','GET',null,s1.cookie);assert.equal(hidden.data.hasActiveApplication,true);assert.equal(hidden.data.applications.length,0);
 assert.equal((await api('/student/applications','POST',body,s1.cookie)).status,409);
 await pool.execute('DELETE FROM rooms WHERE id=?',[roomIds[0]]);
 r=await api('/student/applications','GET',null,s1.cookie);assert.ok(r.data.applications.every(a=>a.room_id===null));assert.equal(r.data.applications.length,0);
 }finally{for(const id of users)await pool.execute('DELETE FROM housing_applications WHERE student_id=?',[id]);for(const id of roomIds)await pool.execute('DELETE FROM rooms WHERE id=?',[id]);for(const id of users)await pool.execute('DELETE FROM users WHERE id=?',[id]);await pool.execute('DELETE FROM areas WHERE code=?',[area]);await pool.end();}
});
