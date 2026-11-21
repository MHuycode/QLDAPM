import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes,createHash} from 'node:crypto';import {pool} from '../src/config/db.js';import {localDate} from '../src/models/application.model.js';
const origin=process.env.TEST_ORIGIN||'http://localhost:3000';
async function api(path,method='GET',body,cookie){const r=await fetch(origin+'/api'+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});return{status:r.status,data:await r.json()};}
test('Hỗ trợ: lưu trú hiện tại, quyền khu/cá nhân, tiến độ, phân công và xác nhận',async()=>{
 const stamp=Date.now().toString(),area='Support_'+stamp,other='Else_'+stamp;const ids=[];let n=0,roomId,ticketId;
 async function user(role,zone=null){const i=n++;const [u]=await pool.execute("INSERT INTO users(name,email,student_code,password_hash,role,area,gender,school) VALUES(?,?,?,?,?,?,'male','Test school')",['Support test '+i,'support'+stamp+i+'@example.com',role==='student'?stamp.slice(-10)+i:null,'not-a-login',role,zone]);ids.push(u.insertId);const token=randomBytes(32).toString('hex');await pool.execute('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)',[createHash('sha256').update(token).digest('hex'),u.insertId,new Date(Date.now()+3600000)]);return{id:u.insertId,cookie:'ktx_session='+token};}
 try{
 await pool.execute('INSERT INTO areas(code,name) VALUES(?,?),(?,?)',[area,'Support area',other,'Other']);const manager=await user('manager',area),otherManager=await user('manager',other),handler=await user('manager',area),admin=await user('admin'),s1=await user('student'),s2=await user('student');
 const [r]=await pool.execute("INSERT INTO rooms(area_code,code,gender,room_type,capacity) VALUES(?,'101','male','Tiêu chuẩn',1)",[area]);roomId=r.insertId;await pool.execute('INSERT INTO beds(room_id,position) VALUES(?,1)',[roomId]);
 const body={category:'damage',priority:'urgent',title:'Đèn bàn bị hỏng',description:'Đèn tại bàn học không sáng từ tối hôm qua.'};
 assert.equal((await api('/support/tickets')).status,401);assert.equal((await api('/support/tickets','POST',body,s1.cookie)).status,409);
 const app=await api('/student/applications','POST',{roomId,phone:'0912345678',arrivalDate:localDate(),durationMonths:6},s1.cookie);assert.equal(app.status,201);
 assert.equal((await api('/staff/applications/'+app.data.id+'/review','POST',{action:'approve'},manager.cookie)).status,200);
 const [stays]=await pool.execute('SELECT id FROM residence_stays WHERE application_id=?',[app.data.id]);const stayId=stays[0].id;
 assert.equal((await api('/support/tickets','POST',body,s1.cookie)).status,409);await api('/staff/stays/'+stayId+'/action','POST',{action:'checkin'},manager.cookie);
 assert.equal((await api('/support/tickets','POST',{...body,title:'a'},s1.cookie)).status,400);
 let created=await api('/support/tickets','POST',{...body,area_code:other,room_code:'999',student_id:s2.id,status:'closed'},s1.cookie);assert.equal(created.status,201);ticketId=created.data.id;
 assert.equal((await api('/support/tickets','POST',body,s1.cookie)).status,409);
 const path='/support/tickets/'+ticketId;let detail=await api(path,'GET',null,s1.cookie);assert.equal(detail.data.ticket.area_code,area);assert.equal(detail.data.ticket.room_code,'101');assert.equal(detail.data.ticket.student_id,s1.id);assert.equal(detail.data.ticket.status,'submitted');
 assert.equal((await api(path+'/list-entry','DELETE',null,s1.cookie)).status,409);
 assert.equal((await api(path,'GET',null,s2.cookie)).status,404);assert.equal((await api(path,'GET',null,otherManager.cookie)).status,404);assert.equal((await api('/support/tickets','GET',null,s2.cookie)).data.tickets.length,0);assert.equal((await api('/support/tickets','GET',null,otherManager.cookie)).data.tickets.length,0);
 assert.equal((await api(path,'PATCH',{status:'in_progress',version:1,note:'Tiếp nhận'},s1.cookie)).status,403);
 assert.equal((await api(path,'PATCH',{status:'in_progress',version:1,note:'Tiếp nhận'},otherManager.cookie)).status,404);
 assert.equal((await api(path,'PATCH',{status:'resolved',version:1,note:'Bỏ bước'},manager.cookie)).status,409);
 assert.equal((await api(path,'PATCH',{status:'in_progress',version:1,note:'Tiếp nhận',assignedTo:otherManager.id},admin.cookie)).status,400);
 assert.equal((await api(path+'/action','POST',{action:'confirm',version:1},s1.cookie)).status,409);
 assert.equal((await api(path,'PATCH',{status:'accepted',version:1,note:'Old stage disabled'},manager.cookie)).status,409);
 const race=await Promise.all([manager,admin].map(u=>api(path,'PATCH',{status:'in_progress',version:1,note:'Đã nhận phiếu',},u.cookie)));assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 const receiver=[manager,admin][race.findIndex(r=>r.status===200)];
 assert.equal((await api(path,'GET',null,s1.cookie)).data.ticket.assigned_to,receiver.id);
 assert.equal((await api(path,'PATCH',{status:'in_progress',version:2,note:'Cannot reassign',assignedTo:handler.id},manager.cookie)).status,400);
 assert.equal((await api(path,'PATCH',{status:'in_progress',version:2,note:'Cannot clear',assignedTo:null},admin.cookie)).status,400);
 assert.equal((await api(path+'/action','POST',{action:'cancel',version:2},s1.cookie)).status,409);
 assert.equal((await api(path,'PATCH',{status:'in_progress',version:2,note:'Đang thay bóng đèn',},manager.cookie)).status,200);
 assert.equal((await api(path,'PATCH',{status:'resolved',version:3,note:'Old stage disabled'},handler.cookie)).status,409);
 for(const staff of [manager,admin])assert.equal((await api(path,'PATCH',{status:'closed',version:3,note:'Staff cannot close'},staff.cookie)).status,409);
 assert.equal((await api(path+'/action','POST',{action:'confirm',version:3},s2.cookie)).status,404);
 assert.equal((await api(path+'/action','POST',{action:'confirm',version:3},manager.cookie)).status,403);
 assert.equal((await api(path+'/list-entry','DELETE',null,s1.cookie)).status,409);
 assert.equal((await api(path+'/action','POST',{action:'confirm',version:3},s1.cookie)).status,200);
 assert.equal((await api(path+'/action','POST',{action:'confirm',version:4},s1.cookie)).status,409);
 detail=await api(path,'GET',null,s1.cookie);assert.equal(detail.data.ticket.status,'closed');assert.ok(detail.data.events.some(e=>e.action==='confirm'));assert.equal(detail.data.ticket.assigned_to,receiver.id);
 assert.equal((await api(path+'/list-entry','DELETE',null,s2.cookie)).status,404);
 assert.equal((await api(path+'/list-entry','DELETE',null,otherManager.cookie)).status,404);
 assert.equal((await api(path+'/list-entry','DELETE',null,s1.cookie)).status,200);
 assert.ok(!(await api('/support/tickets','GET',null,s1.cookie)).data.tickets.some(t=>t.id===ticketId));
 assert.ok((await api('/support/tickets','GET',null,manager.cookie)).data.tickets.some(t=>t.id===ticketId));
 assert.ok((await api(path,'GET',null,s1.cookie)).data.events.length>0);
 const cancel=await api('/support/tickets','POST',{...body,title:'Vòi nước nhỏ giọt'},s1.cookie);assert.equal(cancel.status,201);assert.equal((await api('/support/tickets/'+cancel.data.id+'/action','POST',{action:'cancel',version:1},s1.cookie)).status,200);
 const reject=await api('/support/tickets','POST',{...body,title:'Yêu cầu kiểm tra khác'},s1.cookie);assert.equal((await api('/support/tickets/'+reject.data.id,'PATCH',{status:'rejected',version:1,note:'Không thuộc phạm vi sửa chữa'},manager.cookie)).status,200);
 const extra=await api('/support/tickets','POST',{...body,title:'Kiểm tra thiết bị chung'},s1.cookie);const extraPath='/support/tickets/'+extra.data.id;
 assert.equal((await api(extraPath,'PATCH',{status:'in_progress',version:1,note:'Tiếp nhận',assignedTo:manager.id},manager.cookie)).status,200);
 assert.equal((await api(extraPath,'PATCH',{status:'in_progress',version:2,note:'Cannot reassign',assignedTo:handler.id},manager.cookie)).status,400);
 assert.equal((await api(extraPath,'PATCH',{status:'in_progress',version:2,note:'Working on request'},handler.cookie)).status,200);
 assert.equal((await api(extraPath,'PATCH',{status:'closed',version:3,note:'Cannot close request'},admin.cookie)).status,409);
 assert.equal((await api(extraPath+'/action','POST',{action:'confirm',version:3},s1.cookie)).status,200);
 assert.equal((await api(extraPath,'GET',null,s1.cookie)).data.ticket.assigned_to,manager.id);

 const checkout=await api('/student/stays/'+stayId+'/requests','POST',{kind:'checkout',reason:'Xin trả phòng đang ở'},s1.cookie);assert.equal(checkout.status,201);assert.equal((await api('/staff/stay-requests/'+checkout.data.id+'/review','POST',{action:'approve'},manager.cookie)).status,200);assert.equal((await api('/support/tickets','POST',{...body,title:'Không thể gửi sau trả'},s1.cookie)).status,409);assert.equal((await api(path,'GET',null,s1.cookie)).status,200);
 assert.ok(!(await api('/support/tickets?status=closed&category=damage','GET',null,manager.cookie)).data.tickets.some(t=>t.id===ticketId));assert.ok(!(await api('/support/tickets','GET',null,admin.cookie)).data.tickets.some(t=>t.id===ticketId));assert.equal((await api(path,'GET',null,manager.cookie)).status,404);
 }finally{for(const id of ids)await pool.execute('DELETE FROM support_tickets WHERE student_id=?',[id]);for(const id of ids)await pool.execute('DELETE FROM housing_applications WHERE student_id=?',[id]);if(roomId){await pool.execute('UPDATE beds SET student_id=NULL WHERE room_id=?',[roomId]);await pool.execute('DELETE FROM rooms WHERE id=?',[roomId]);}for(const id of ids)await pool.execute('DELETE FROM users WHERE id=?',[id]);await pool.execute('DELETE FROM areas WHERE code IN (?,?)',[area,other]);await pool.end();}
});
