import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes,createHash} from 'node:crypto';import {pool} from '../src/config/db.js';import {addMonths} from '../src/models/residence.model.js';import {localDate} from '../src/models/application.model.js';
const origin=process.env.TEST_ORIGIN||'http://localhost:3000';
async function api(path,method='GET',body,cookie){const r=await fetch(origin+'/api'+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()};}
test('Lưu trú: nhận, chuyển, gia hạn, trả, lịch sử và phân quyền',async()=>{
 assert.equal(addMonths('2024-01-31',1),'2024-02-29');assert.equal(addMonths('2025-01-31',1),'2025-02-28');
 const stamp=Date.now().toString(),area='Stay_'+stamp,other='Else_'+stamp;const users=[],rooms=[];let index=0;
 async function account(role,zone=null){const n=index++;const [u]=await pool.execute("INSERT INTO users(name,email,student_code,password_hash,role,area,gender,school) VALUES(?,?,?,?,?,?,'male','Test school')",['Stay test '+n,'stay'+stamp+n+'@example.com',role==='student'?stamp.slice(-10)+n:null,'not-a-login',role,zone]);users.push(u.insertId);const token=randomBytes(32).toString('hex');await pool.execute('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)',[createHash('sha256').update(token).digest('hex'),u.insertId,new Date(Date.now()+3600000)]);return{id:u.insertId,cookie:'ktx_session='+token};}
 async function room(code,zone=area,gender='male',type='Tiêu chuẩn'){const [r]=await pool.execute("INSERT INTO rooms(area_code,code,gender,room_type,capacity,status) VALUES(?,?,?,?,1,'available')",[zone,code,gender,type]);rooms.push(r.insertId);const [b]=await pool.execute('INSERT INTO beds(room_id,position) VALUES(?,1)',[r.insertId]);return{id:r.insertId,bed:b.insertId,code};}
 async function allocation(student,room,manager){const [h]=await pool.execute("INSERT INTO housing_applications(student_id,room_id,area_code,room_code,room_type,student_name,student_code,gender,phone,school,arrival_date,duration_months,status) SELECT id,?,?,?,'Tiêu chuẩn',name,student_code,gender,'0912345678',school,?,6,'approved' FROM users WHERE id=?",[room.id,area,room.code,localDate(),student.id]);assert.equal((await api('/staff/applications/'+h.insertId+'/review','POST',{action:'approve'},manager.cookie)).status,200);const [rows]=await pool.execute('SELECT id FROM residence_stays WHERE application_id=?',[h.insertId]);return {id:rows[0].id,application:h.insertId,owner:student};}
 try{
 await pool.execute('INSERT INTO areas(code,name) VALUES(?,?),(?,?)',[area,'Stay area',other,'Other']);const manager=await account('manager',area),outsider=await account('manager',other),admin=await account('admin');const s1=await account('student'),s2=await account('student'),s3=await account('student');const r1=await room('101'),r2=await room('102'),r3=await room('103'),rf=await room('104',area,'female'),rt=await room('105',area,'male','Khác'),ro=await room('201',other);
 const stay=await allocation(s1,r1,manager);const action=async(st,a,extra={},cookie=manager.cookie)=>{
 if(!['renew','transfer','checkout'].includes(a))return api('/staff/stays/'+st.id+'/action','POST',{action:a,...extra},cookie);
 let roomId;if(a==='transfer'){const [r]=await pool.execute('SELECT room_id FROM beds WHERE id=?',[extra.bedId]);roomId=r[0]?.room_id;}
 const created=await api('/student/stays/'+st.id+'/requests','POST',{kind:a,months:extra.months,roomId,reason:'Lý do kiểm thử'},st.owner.cookie);
 if(created.status!==201)return created;return api('/staff/stay-requests/'+created.data.id+'/review','POST',{action:'approve'},cookie);
 };
 assert.equal((await api('/staff/stays')).status,401);assert.equal((await api('/staff/stays','GET',null,s1.cookie)).status,403);assert.equal((await api('/staff/stays/'+stay.id+'/options','GET',null,outsider.cookie)).status,403);assert.equal((await action(stay,'checkin',{},outsider.cookie)).status,403);assert.equal((await action(stay,'checkin',{},s1.cookie)).status,403);
 assert.equal((await api('/student/stays','GET',null,s2.cookie)).data.stays.length,0);
 assert.equal((await api('/rooms/'+r1.id+'/students')).status,401);
 assert.equal((await api('/rooms/'+r1.id+'/students','GET',null,s1.cookie)).status,403);
 assert.equal((await api('/rooms/'+r1.id+'/students','GET',null,outsider.cookie)).status,403);
 assert.equal((await api('/rooms/invalid/students','GET',null,manager.cookie)).status,400);
 assert.equal((await api('/rooms/0/students','GET',null,admin.cookie)).status,404);
 assert.deepEqual((await api('/rooms/'+r1.id+'/students','GET',null,manager.cookie)).data.students,[]);
 assert.equal((await action(stay,'renew',{months:1})).status,409);assert.equal((await action(stay,'transfer',{bedId:r2.bed})).status,409);
 assert.equal((await api('/staff/stays/'+stay.id+'/action','POST',{action:'renew',months:1},manager.cookie)).status,403);
 assert.equal((await api('/student/stays/'+stay.id+'/requests','POST',{kind:'renew',months:1,reason:'Không đúng chủ'},s2.cookie)).status,404);
 assert.equal((await action(stay,'checkin')).status,200);assert.equal((await action(stay,'checkin')).status,409);
 for(const viewer of [manager,admin]){
 const details=await api('/rooms/'+r1.id+'/students','GET',null,viewer.cookie);assert.equal(details.status,200);assert.equal(details.data.room.id,r1.id);assert.equal(details.data.students.length,1);assert.equal(details.data.students[0].id,s1.id);assert.equal(details.data.students[0].phone,'0912345678');assert.equal(details.data.students[0].school,'Test school');assert.ok(!('password_hash' in details.data.students[0]));
 }
 assert.equal((await api('/staff/stays/'+stay.id+'/list-entry','DELETE',null,manager.cookie)).status,409);
 assert.equal((await api('/student/stays/'+stay.id+'/list-entry','DELETE',null,s1.cookie)).status,409);
 assert.equal((await api('/dashboard','GET',null,s1.cookie)).data.residence.stay.status,'active');
 let view=await api('/student/stays','GET',null,s1.cookie);assert.equal(view.data.stays[0].status,'active');assert.equal(view.data.stays[0].start_date,localDate());const previousEnd=view.data.stays[0].end_date;
 const requested=await api('/student/stays/'+stay.id+'/requests','POST',{kind:'renew',months:1,reason:'Cần thêm thời gian'},s1.cookie);assert.equal(requested.status,201);
 assert.equal((await api('/stay-requests/'+requested.data.id+'/list-entry','DELETE',null,s1.cookie)).status,409);
 assert.equal((await api('/student/stays','GET',null,s1.cookie)).data.stays[0].end_date,previousEnd);
 assert.equal((await api('/student/stays/'+stay.id+'/requests','POST',{kind:'renew',months:2,reason:'Yêu cầu trùng'},s1.cookie)).status,409);
 assert.equal((await api('/staff/stay-requests/'+requested.data.id+'/review','POST',{action:'approve'},outsider.cookie)).status,404);
 assert.equal((await api('/staff/stay-requests/'+requested.data.id+'/review','POST',{action:'approve',months:12},manager.cookie)).status,400);
 assert.equal((await api('/staff/stay-requests/'+requested.data.id+'/review','POST',{action:'reject',note:'Chưa phù hợp'},manager.cookie)).status,200);
 assert.equal((await api('/stay-requests/'+requested.data.id+'/list-entry','DELETE',null,s2.cookie)).status,404);
 assert.equal((await api('/stay-requests/'+requested.data.id+'/list-entry','DELETE',null,s1.cookie)).status,200);
 assert.ok(!(await api('/student/stay-requests','GET',null,s1.cookie)).data.requests.some(r=>r.id===requested.data.id));
 assert.ok((await api('/staff/stay-requests','GET',null,manager.cookie)).data.requests.some(r=>r.id===requested.data.id));
 assert.equal((await api('/student/stays','GET',null,s1.cookie)).data.stays[0].end_date,previousEnd);
 assert.equal((await action(stay,'renew',{months:0})).status,400);assert.equal((await action(stay,'renew',{months:2})).status,200);view=await api('/student/stays','GET',null,s1.cookie);assert.equal(view.data.stays[0].end_date,addMonths(previousEnd,2));
 for(const bedId of [rf.bed,ro.bed])assert.equal((await action(stay,'transfer',{bedId})).status,409);
 const choices=await api('/student/stays/'+stay.id+'/change-options','GET',null,s1.cookie);assert.ok(choices.data.rooms.some(r=>r.id===rt.id));assert.ok(!choices.data.rooms.some(r=>r.id===rf.id||r.id===ro.id));
 const [before]=await pool.execute('SELECT student_id FROM beds WHERE id=?',[r1.bed]);assert.equal(before[0].student_id,s1.id);
 const oldTicket=await api('/support/tickets','POST',{title:'Báo hỏng trước khi chuyển',description:'Đèn phòng cũ không hoạt động',category:'damage'},s1.cookie);assert.equal(oldTicket.status,201);
 assert.equal((await action(stay,'transfer',{bedId:r2.bed})).status,200);
 assert.deepEqual((await api('/rooms/'+r1.id+'/students','GET',null,manager.cookie)).data.students,[]);
 assert.equal((await api('/rooms/'+r2.id+'/students','GET',null,manager.cookie)).data.students[0].id,s1.id);
 assert.ok(!(await api('/support/tickets','GET',null,manager.cookie)).data.tickets.some(t=>t.id===oldTicket.data.id));assert.ok(!(await api('/support/tickets','GET',null,admin.cookie)).data.tickets.some(t=>t.id===oldTicket.data.id));assert.equal((await api('/support/tickets/'+oldTicket.data.id,'GET',null,s1.cookie)).status,200);
 const newTicket=await api('/support/tickets','POST',{title:'Báo hỏng tại phòng mới',description:'Ổ điện tại phòng mới không có điện',category:'repair'},s1.cookie);assert.equal(newTicket.status,201);assert.ok((await api('/support/tickets','GET',null,manager.cookie)).data.tickets.some(t=>t.id===newTicket.data.id));const [after]=await pool.execute('SELECT id,student_id FROM beds WHERE id IN (?,?) ORDER BY id',[r1.bed,r2.bed]);assert.equal(after[0].student_id,null);assert.equal(after[1].student_id,s1.id);
 view=await api('/student/stays','GET',null,s1.cookie);assert.equal(view.data.stays[0].room_code,'102');assert.equal(view.data.stays[0].end_date,addMonths(previousEnd,2));
 assert.equal((await action(stay,'transfer',{bedId:rt.bed})).status,200);
 const changedType=(await api('/student/stays','GET',null,s1.cookie)).data.stays[0];assert.equal(changedType.room_type,'Khác');assert.equal(changedType.room_code,'105');
 const pendingCheckout=await api('/student/stays/'+stay.id+'/requests','POST',{kind:'renew',months:1,reason:'Gia h?n c?n ch?'},s1.cookie);assert.equal(pendingCheckout.status,201);
 await pool.execute('UPDATE users SET eligible=0 WHERE id=?',[s1.id]);assert.equal((await action(stay,'renew',{months:1})).status,409);
 assert.equal((await api('/student/stay-requests/'+pendingCheckout.data.id+'/cancel','POST',{},s1.cookie)).status,200);
 const returnRequest=await api('/student/stays/'+stay.id+'/requests','POST',{kind:'checkout',reason:'Xin trả phòng đang ở'},s1.cookie);assert.equal(returnRequest.status,201);
 assert.equal((await api('/student/stays','GET',null,s1.cookie)).data.stays[0].status,'active');
 assert.equal((await api('/staff/stay-requests/'+returnRequest.data.id+'/review','POST',{action:'reject',note:'Chưa hoàn tất bàn giao'},manager.cookie)).status,200);
 const [keptBed]=await pool.execute('SELECT student_id FROM beds WHERE id=(SELECT bed_id FROM residence_stays WHERE id=?)',[stay.id]);assert.equal(keptBed[0].student_id,s1.id);
 assert.equal((await api('/staff/stays/'+stay.id+'/action','POST',{action:'checkout'},manager.cookie)).status,403);
 assert.equal((await action(stay,'checkout')).status,200);assert.equal((await action(stay,'checkout')).status,409);
 assert.deepEqual((await api('/rooms/'+rt.id+'/students','GET',null,manager.cookie)).data.students,[]);
 assert.equal((await api('/dashboard','GET',null,s1.cookie)).data.residence.stay.status,'ended');
 assert.equal((await api('/staff/stays/'+stay.id+'/list-entry','DELETE',null,s1.cookie)).status,403);
 assert.equal((await api('/staff/stays/'+stay.id+'/list-entry','DELETE',null,outsider.cookie)).status,404);
 assert.equal((await api('/staff/stays/'+stay.id+'/list-entry','DELETE',null,manager.cookie)).status,200);
 assert.ok(!(await api('/staff/stays','GET',null,manager.cookie)).data.stays.some(s=>s.id===stay.id));
 assert.ok((await api('/staff/stays','GET',null,admin.cookie)).data.stays.some(s=>s.id===stay.id));
 assert.equal((await api('/student/stay-requests','GET',null,s1.cookie)).data.requests.find(r=>r.id===pendingCheckout.data.id).status,'cancelled');
 view=await api('/student/stays','GET',null,s1.cookie);assert.equal(view.data.stays[0].status,'ended');assert.ok(view.data.events.some(e=>e.action==='transfer'));assert.ok(view.data.events.some(e=>e.action==='checkout'));
 assert.equal((await api('/student/stays/'+stay.id+'/list-entry','DELETE',null,s2.cookie)).status,404);
 assert.equal((await api('/student/stays/'+stay.id+'/list-entry','DELETE',null,admin.cookie)).status,403);
 assert.equal((await api('/student/stays/'+stay.id+'/list-entry','DELETE',null,s1.cookie)).status,200);
 assert.equal((await api('/student/stays/'+stay.id+'/list-entry','DELETE',null,s1.cookie)).status,200);
 view=await api('/student/stays','GET',null,s1.cookie);assert.ok(!view.data.stays.some(s=>s.id===stay.id));assert.ok(!view.data.events.some(e=>e.stay_id===stay.id));
 assert.equal((await api('/student/stays/history')).status,401);
 for(const staff of [manager,admin])assert.equal((await api('/student/stays/history','GET',null,staff.cookie)).status,403);
 const history=await api('/student/stays/history','GET',null,s1.cookie);assert.equal(history.status,200);
 assert.equal(history.data.stays.find(s=>s.id===stay.id).status,'ended');
 for(const action of ['checkin','transfer','renew','checkout'])assert.ok(history.data.events.some(e=>e.stay_id===stay.id&&e.action===action));
 assert.ok(history.data.events.some(e=>e.action==='transfer'&&e.details.includes('101')&&e.details.includes('102')));
 const otherHistory=await api('/student/stays/history?studentId='+s1.id,'GET',null,s2.cookie);
 assert.equal(otherHistory.status,200);assert.ok(!otherHistory.data.stays.some(s=>s.id===stay.id));assert.ok(!otherHistory.data.events.some(e=>e.stay_id===stay.id));
 assert.ok((await api('/staff/stays','GET',null,admin.cookie)).data.stays.some(s=>s.id===stay.id));
 const [ended]=await pool.execute('SELECT status,assigned_bed_id FROM housing_applications WHERE id=?',[stay.application]);assert.equal(ended[0].status,'completed');assert.equal(ended[0].assigned_bed_id,null);
 assert.equal((await api('/student/applications/'+stay.application+'/list-entry','DELETE',null,s2.cookie)).status,404);
 for(const staff of [manager,admin])assert.equal((await api('/student/applications/'+stay.application+'/list-entry','DELETE',null,staff.cookie)).status,403);
 assert.ok((await api('/student/applications','GET',null,s1.cookie)).data.applications.some(a=>a.id===stay.application));
 assert.equal((await api('/student/applications/'+stay.application+'/list-entry','DELETE',null,s1.cookie)).status,200);
 assert.equal((await api('/student/applications/'+stay.application+'/list-entry','DELETE',null,s1.cookie)).status,200);
 assert.ok(!(await api('/student/applications','GET',null,s1.cookie)).data.applications.some(a=>a.id===stay.application));
 const [retained]=await pool.execute('SELECT h.id FROM housing_applications h JOIN residence_stays s ON s.application_id=h.id WHERE h.id=?',[stay.application]);assert.equal(retained.length,1);
 await pool.execute('UPDATE users SET eligible=1 WHERE id=?',[s1.id]);assert.equal((await api('/student/applications','POST',{roomId:(await room('106')).id,phone:'0912345678',arrivalDate:localDate(),durationMonths:3},s1.cookie)).status,201);
 const stay2=await allocation(s2,r1,manager);assert.equal((await action(stay2,'checkout',{},admin.cookie)).status,200); // cancel a reserved bed
 const stay3=await allocation(s2,r1,manager),stay4=await allocation(s3,r2,manager);await action(stay3,'checkin');await action(stay4,'checkin');
 const race=await Promise.all([action(stay3,'transfer',{bedId:r3.bed}),action(stay4,'transfer',{bedId:r3.bed})]);assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 const [allocated]=await pool.execute('SELECT student_id FROM beds WHERE room_id IN (?,?,?) AND student_id IS NOT NULL',[r1.id,r2.id,r3.id]);assert.equal(allocated.length,2);assert.equal(new Set(allocated.map(b=>b.student_id)).size,2);
 }finally{for(const id of users)await pool.execute('DELETE FROM housing_applications WHERE student_id=?',[id]);for(const id of rooms){await pool.execute('UPDATE beds SET student_id=NULL WHERE room_id=?',[id]);await pool.execute('DELETE FROM rooms WHERE id=?',[id]);}for(const id of users)await pool.execute('DELETE FROM users WHERE id=?',[id]);await pool.execute('DELETE FROM areas WHERE code IN (?,?)',[area,other]);await pool.end();}
});
