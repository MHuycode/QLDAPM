import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes,createHash} from 'node:crypto';
import {pool} from '../src/config/db.js';import {localDate} from '../src/models/application.model.js';
const origin=process.env.TEST_ORIGIN||'http://localhost:3000';
async function api(path,method='GET',body,cookie){const r=await fetch(origin+'/api'+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});return{status:r.status,data:await r.json()};}
test('Xét duyệt đúng phòng đăng kí, không cho đổi phòng và không vượt sức chứa',async()=>{
 const stamp=Date.now().toString(),area='Review_'+stamp,other='Other_'+stamp;const users=[],rooms=[];let count=0;
 async function account(role,zone=null){const n=count++;const [r]=await pool.execute("INSERT INTO users(name,email,student_code,password_hash,role,area,gender,school) VALUES(?,?,?,?,?,?,'male','Test school')",['Review test '+n,'review'+stamp+n+'@example.com',role==='student'?stamp.slice(-10)+n:null,'not-a-login',role,zone]);users.push(r.insertId);const token=randomBytes(32).toString('hex');await pool.execute('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)',[createHash('sha256').update(token).digest('hex'),r.insertId,new Date(Date.now()+3600000)]);return{id:r.insertId,cookie:'ktx_session='+token};}
 async function room(code,zone,gender='male',type='Tiêu chuẩn'){const [r]=await pool.execute("INSERT INTO rooms(area_code,code,gender,room_type,capacity,status) VALUES(?,?,?,?,1,'available')",[zone,code,gender,type]);rooms.push(r.insertId);const [b]=await pool.execute('INSERT INTO beds(room_id,position) VALUES(?,1)',[r.insertId]);return{id:r.insertId,bed:b.insertId};}
 try{
 await pool.execute('INSERT INTO areas(code,name) VALUES(?,?),(?,?)',[area,'Review test area',other,'Other area']);
 const manager=await account('manager',area),outsider=await account('manager',other),admin=await account('admin');const students=await Promise.all([account('student'),account('student'),account('student'),account('student')]);
 const preferred=await room('101',area),alternate=await room('102',area),female=await room('103',area,'female'),different=await room('104',area,'male','Loại khác'),foreign=await room('201',other);
 const apps=[];for(const student of students){const r=await api('/student/applications','POST',{roomId:preferred.id,phone:'0912345678',school:'Test school',arrivalDate:localDate(),durationMonths:6},student.cookie);assert.equal(r.status,201);apps.push(r.data.id);}

 const review=(id,action,note='',cookie=manager.cookie)=>api('/staff/applications/'+id+'/review','POST',{action,note},cookie);
 const hide=(id,cookie=manager.cookie)=>api('/staff/applications/'+id+'/list-entry','DELETE',null,cookie);
 assert.equal((await hide(apps[0],students[0].cookie)).status,403);
 assert.equal((await hide(apps[0],outsider.cookie)).status,404);
 assert.equal((await hide(apps[0])).status,409);
 assert.equal((await hide(apps[1])).status,409);
 assert.equal((await api('/staff/applications')).status,401);assert.equal((await api('/staff/applications','GET',null,students[0].cookie)).status,403);
 assert.ok(!(await api('/staff/applications','GET',null,outsider.cookie)).data.applications.some(h=>apps.includes(h.id)));
 assert.equal((await review(apps[0],'approve','',outsider.cookie)).status,403);
 assert.equal((await api('/staff/applications/'+apps[0]+'/options','GET',null,outsider.cookie)).status,403);
 for(const cookie of [manager.cookie,admin.cookie])assert.equal((await api('/staff/applications/'+apps[0]+'/assign','POST',{bedId:alternate.bed},cookie)).status,403);
 assert.equal((await api('/staff/applications/'+apps[0]+'/review','POST',{action:'approve',roomId:alternate.id},admin.cookie)).status,400);
 await pool.execute("UPDATE rooms SET status='maintenance' WHERE id=?",[preferred.id]);assert.equal((await review(apps[0],'approve')).status,409);await pool.execute("UPDATE rooms SET status='available' WHERE id=?",[preferred.id]);
 await pool.execute('UPDATE areas SET active=0 WHERE code=?',[area]);assert.equal((await review(apps[0],'approve')).status,409);await pool.execute('UPDATE areas SET active=1 WHERE code=?',[area]);
 assert.equal((await review(apps[0],'waitlist','Chờ chỗ')).status,200);
 const waiting=await api('/staff/applications?status=waitlisted','GET',null,manager.cookie);assert.ok(waiting.data.applications.some(h=>h.id===apps[0]));
 const options=await api('/staff/applications/'+apps[0]+'/options','GET',null,manager.cookie);assert.equal(options.status,200);assert.equal(options.data.beds,undefined);assert.equal(options.data.preferredRoom.code,'101');
 const results=await Promise.all([review(apps[0],'approve'),review(apps[1],'approve','',admin.cookie)]);assert.deepEqual(results.map(r=>r.status).sort(),[200,200]);const winner=results[0].data.status==='waitlisted'?1:0,loser=1-winner;
 const [beds]=await pool.execute('SELECT id,student_id FROM beds WHERE id IN (?,?) ORDER BY id',[preferred.bed,alternate.bed]);assert.equal(beds[0].student_id,students[winner].id);assert.equal(beds[1].student_id,null);
 const fullDecision=await review(apps[loser],'approve');assert.equal(fullDecision.status,200);assert.equal(fullDecision.data.status,'waitlisted');
 const [notAllocated]=await pool.execute('SELECT assigned_bed_id FROM housing_applications WHERE id=?',[apps[loser]]);assert.equal(notAllocated[0].assigned_bed_id,null);
 const fullView=await api('/staff/applications','GET',null,manager.cookie);
 const fullApplication=fullView.data.applications.find(h=>h.id===apps[loser]);assert.equal(Number(fullApplication.preferred_occupied),1);assert.equal(fullApplication.preferred_capacity,1);assert.equal(fullApplication.eligible,1);
 const [loserState]=await pool.execute('SELECT status FROM housing_applications WHERE id=?',[apps[loser]]);
 if(loserState[0].status!=='waitlisted')assert.equal((await review(apps[loser],'waitlist','Phòng đăng kí đã đầy')).status,200);
 else assert.equal(loserState[0].status,'waitlisted');
 assert.equal((await review(apps[winner],'approve')).status,409);assert.equal((await review(apps[winner],'reject','Không thể')).status,409);
 const studentView=await api('/student/applications','GET',null,students[winner].cookie);assert.equal(studentView.data.applications[0].assigned_room_code,'101');
 assert.equal((await api('/rooms/'+preferred.id,'DELETE',null,manager.cookie)).status,409);
 assert.equal((await review(apps[2],'reject')).status,400);await pool.execute('UPDATE users SET eligible=0 WHERE id=?',[students[2].id]);assert.equal((await review(apps[2],'approve')).status,409);assert.equal((await review(apps[2],'reject','Không đủ điều kiện')).status,200);
 assert.equal((await api('/student/applications/'+apps[2]+'/list-entry','DELETE',null,students[2].cookie)).status,200);
 assert.ok(!(await api('/student/applications','GET',null,students[2].cookie)).data.applications.some(h=>h.id===apps[2]));
 assert.ok((await api('/staff/applications','GET',null,manager.cookie)).data.applications.some(h=>h.id===apps[2]));
 await pool.execute('UPDATE users SET eligible=0 WHERE id=?',[students[3].id]);assert.equal((await review(apps[3],'approve')).status,409);const [waitingState]=await pool.execute('SELECT status FROM housing_applications WHERE id=?',[apps[3]]);if(waitingState[0].status!=='waitlisted')assert.equal((await review(apps[3],'waitlist','Chờ điều kiện')).status,200);
 const [stays]=await pool.execute('SELECT id FROM residence_stays WHERE application_id=?',[apps[winner]]);const checkout=await api('/student/stays/'+stays[0].id+'/requests','POST',{kind:'checkout',reason:'Xin hủy chỗ đã đăng kí'},students[winner].cookie);assert.equal(checkout.status,201);assert.equal((await api('/staff/stay-requests/'+checkout.data.id+'/review','POST',{action:'approve'},manager.cookie)).status,200);
 assert.equal((await review(apps[loser],'approve')).status,200);
 const [assigned]=await pool.execute('SELECT room_id,area_code,room_code FROM housing_applications WHERE id=?',[apps[loser]]);assert.equal(assigned[0].room_id,preferred.id);assert.equal(assigned[0].room_code,'101');assert.equal(assigned[0].area_code,area);
 const history=await api('/staff/applications/'+apps[loser]+'/options','GET',null,manager.cookie);assert.ok(history.data.events.some(e=>e.action==='reserve'));
 const overview=await api('/dashboard','GET',null,manager.cookie);assert.equal(Number(overview.data.housing.occupied),1);assert.equal(Number(overview.data.reviewSummary.waitlisted),1);
 const cancelPath='/student/applications/'+apps[3]+'/cancel';
 assert.equal((await api(cancelPath,'POST',{},students[2].cookie)).status,409);
 assert.equal((await api(cancelPath,'POST',{},manager.cookie)).status,403);
 assert.equal((await api(cancelPath,'POST',{},students[3].cookie)).status,200);
 assert.equal((await api(cancelPath,'POST',{},students[3].cookie)).status,409);
 const withdrawn=await api('/student/applications','GET',null,students[3].cookie);assert.equal(withdrawn.data.applications[0].status,'cancelled');assert.equal(withdrawn.data.hasActiveApplication,false);
 assert.equal((await review(apps[3],'approve')).status,409);
 assert.ok(!(await api('/staff/applications?status=waitlisted','GET',null,manager.cookie)).data.applications.some(h=>h.id===apps[3]));
 await pool.execute('UPDATE users SET eligible=1 WHERE id=?',[students[3].id]);
 assert.equal((await api('/student/applications','POST',{roomId:alternate.id,phone:'0912345678',arrivalDate:localDate(),durationMonths:6},students[3].cookie)).status,201);
 // Each staff member hides only their own list; all four terminal review statuses are supported.
 for(const id of [apps[winner],apps[loser],apps[2],apps[3]]){
 assert.equal((await hide(id)).status,200);assert.equal((await hide(id)).status,200);
 }
 const managerList=await api('/staff/applications','GET',null,manager.cookie);assert.ok(!managerList.data.applications.some(h=>apps.includes(h.id)));
 const adminList=await api('/staff/applications','GET',null,admin.cookie);assert.ok(apps.every(id=>adminList.data.applications.some(h=>h.id===id)));
 const [kept]=await pool.execute('SELECT COUNT(*) AS count FROM housing_applications WHERE id IN (?,?,?,?)',apps);assert.equal(kept[0].count,4);
 const [keptBed]=await pool.execute('SELECT student_id FROM beds WHERE id=?',[preferred.bed]);assert.equal(keptBed[0].student_id,students[loser].id);
 assert.ok((await api('/student/applications','GET',null,students[loser].cookie)).data.applications.some(h=>h.id===apps[loser]));
 }finally{
 for(const id of users)await pool.execute('DELETE FROM housing_applications WHERE student_id=?',[id]);for(const id of rooms){await pool.execute('UPDATE beds SET student_id=NULL WHERE room_id=?',[id]);await pool.execute('DELETE FROM rooms WHERE id=?',[id]);}for(const id of users)await pool.execute('DELETE FROM users WHERE id=?',[id]);await pool.execute('DELETE FROM areas WHERE code IN (?,?)',[area,other]);await pool.end();
 }
});
