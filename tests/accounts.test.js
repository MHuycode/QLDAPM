import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes,createHash} from 'node:crypto';import bcrypt from 'bcryptjs';import {pool} from '../src/config/db.js';import {localDate} from '../src/models/application.model.js';
const origin=process.env.TEST_ORIGIN||'http://localhost:3000';
async function api(path,method='GET',body,cookie){const r=await fetch(origin+'/api'+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});return{status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
test('Admin quản lý tài khoản: CRUD, khóa, mật khẩu, phiên, bảo vệ hồ sơ và quyền',async()=>{
 const tag=Date.now().toString(),area='Account_'+tag,ids=[];let roomId,n=0;
 const password='Test@2026!',passwordHash=await bcrypt.hash(password,4);
 async function fixture(role){const i=n++;const [r]=await pool.execute("INSERT INTO users(name,email,student_code,password_hash,role,area,gender,school) VALUES(?,?,?,?,?,?,'male','Test school')",['Account '+tag+' '+i,'acc'+tag+i+'@example.com',role==='student'?tag.slice(-10)+i:null,passwordHash,role,role==='manager'?area:null]);ids.push(r.insertId);const token=randomBytes(32).toString('hex');await pool.execute('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)',[createHash('sha256').update(token).digest('hex'),r.insertId,new Date(Date.now()+3600000)]);return{id:r.insertId,cookie:'ktx_session='+token};}
 try{
 await pool.execute('INSERT INTO areas(code,name) VALUES(?,?)',[area,area]);const admin=await fixture('admin'),manager=await fixture('manager'),student=await fixture('student');
 const base='/admin/accounts';assert.equal((await api(base)).status,401);
 const peer=await fixture('admin');
 for(const [actor,target] of [[admin,peer],[peer,admin],[admin,admin]]){
 for(const [suffix,method,body] of [['','PATCH',{name:'Cannot edit peer',email:'peer'+tag+'@example.com',phone:'',gender:'male',role:'admin'}],['/status','PATCH',{active:false}],['/status','PATCH',{active:true}],['/password','PATCH',{password:'Changed@2027'}],['','DELETE']])assert.equal((await api(base+'/'+target.id+suffix,method,body,actor.cookie)).status,403);
 assert.equal((await api('/me','GET',null,target.cookie)).status,200);
 }
 for(const u of [student,manager])for(const [suffix,method,body] of [['','GET'],['','POST',{}],['/'+student.id,'PATCH',{}],['/'+student.id+'/status','PATCH',{active:false}],['/'+student.id+'/password','PATCH',{password}],['/'+student.id,'DELETE']])assert.equal((await api(base+suffix,method,body,u.cookie)).status,403);
 const body={name:'Account '+tag+' created',email:'new'+tag+'@example.com',role:'student',studentCode:tag.slice(-10)+'88',school:'Test school',gender:'male',phone:'0912345678',eligible:true,password};
 assert.equal((await api(base,'POST',{...body,password:'weak'},admin.cookie)).status,400);
 assert.equal((await api(base,'POST',{...body,role:'manager',area:'not-a-real-area'},admin.cookie)).status,400);
 let r=await api(base,'POST',body,admin.cookie);assert.equal(r.status,201);const id=r.data.id;ids.push(id);
 assert.equal((await api(base,'POST',body,admin.cookie)).status,409);
 const query=base+'?q='+tag;let list=await api(query,'GET',null,admin.cookie);assert.equal(list.status,200);assert.ok(list.data.accounts.some(u=>u.id===id));assert.ok(list.data.accounts.every(u=>!('password_hash' in u)&&!('password' in u)));
 assert.equal((await api(base+'/'+id,'PATCH',{...body,role:'admin'},admin.cookie)).status,400);
 assert.equal((await api(base+'/'+id,'PATCH',{...body,name:'Updated '+tag,eligible:false},admin.cookie)).status,200);
 assert.equal((await api(base+'/'+id,'PATCH',{...body,eligible:true},admin.cookie)).status,200);
 const login=()=>api('/auth/login','POST',{email:body.email,password});let logged=await login();assert.equal(logged.status,200);
 assert.equal((await api(base+'/'+admin.id+'/status','PATCH',{active:false},admin.cookie)).status,403);
 assert.equal((await api(base+'/'+admin.id,'DELETE',null,admin.cookie)).status,403);
 assert.equal((await api(base+'/'+id+'/status','PATCH',{active:false},admin.cookie)).status,200);
 assert.equal((await api('/me','GET',null,logged.cookie)).status,401);assert.equal((await login()).status,403);
 assert.ok((await api(base+'?active=0&q='+tag,'GET',null,admin.cookie)).data.accounts.some(u=>u.id===id));
 assert.equal((await api(base+'/'+id+'/status','PATCH',{active:true},admin.cookie)).status,200);logged=await login();assert.equal(logged.status,200);
 assert.equal((await api(base+'/'+id+'/password','PATCH',{password:'Newpass@2027'},admin.cookie)).status,200);
 assert.equal((await api('/me','GET',null,logged.cookie)).status,401);assert.equal((await login()).status,401);
 logged=await api('/auth/login','POST',{email:body.email,password:'Newpass@2027'});assert.equal(logged.status,200);
 const [room]=await pool.execute("INSERT INTO rooms(area_code,code,gender,room_type,capacity) VALUES(?,'101','male','Test room',1)",[area]);roomId=room.insertId;await pool.execute('INSERT INTO beds(room_id,position) VALUES(?,1)',[roomId]);
 const app=await api('/student/applications','POST',{roomId,phone:'0912345678',arrivalDate:localDate(),durationMonths:6},logged.cookie);assert.equal(app.status,201);
 assert.equal((await api(base+'/'+id,'DELETE',null,admin.cookie)).status,409);
 assert.equal((await api(base+'/'+id,'PATCH',{...body,gender:'female'},admin.cookie)).status,409);
 assert.equal((await api('/student/applications/'+app.data.id+'/cancel','POST',{},logged.cookie)).status,200);
 assert.equal((await api(base+'/'+id,'DELETE',null,admin.cookie)).status,200);
 assert.equal((await api('/me','GET',null,logged.cookie)).status,401);
 assert.equal((await api('/auth/login','POST',{email:body.email,password:'Newpass@2027'})).status,403);
 list=await api(query,'GET',null,admin.cookie);assert.ok(!list.data.accounts.some(u=>u.id===id));
 assert.equal((await api(base+'/'+id,'PATCH',body,admin.cookie)).status,404);
 const [history]=await pool.execute('SELECT h.status,u.deleted_at FROM housing_applications h JOIN users u ON u.id=h.student_id WHERE h.id=?',[app.data.id]);assert.equal(history[0].status,'cancelled');assert.ok(history[0].deleted_at);
 // Pagination and role filtering use only matching, non-deleted accounts.
 for(let i=0;i<22;i++)await fixture('student');list=await api(query+'&role=student','GET',null,admin.cookie);assert.equal(list.data.accounts.length,20);assert.ok(list.data.accounts.every(u=>u.role==='student'));const next=await api(query+'&role=student&page=2','GET',null,admin.cookie);assert.equal(next.data.accounts.length,3);assert.ok(next.data.accounts.every(u=>!list.data.accounts.some(v=>v.id===u.id)));
 }finally{for(const id of ids)await pool.execute('DELETE FROM housing_applications WHERE student_id=?',[id]);if(roomId){await pool.execute('UPDATE beds SET student_id=NULL WHERE room_id=?',[roomId]);await pool.execute('DELETE FROM rooms WHERE id=?',[roomId]);}for(const id of ids)await pool.execute('DELETE FROM users WHERE id=?',[id]);await pool.execute('DELETE FROM areas WHERE code=?',[area]);await pool.end();}
});
