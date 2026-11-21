import test from 'node:test';
import assert from 'node:assert/strict';
import {pool} from '../src/config/db.js';
const origin=process.env.TEST_ORIGIN||'http://localhost:3000';
async function request(path,method='GET',body,cookie){const r=await fetch(origin+'/api'+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
test('Luồng tài khoản, phân quyền và phiên đăng nhập MySQL',async()=>{
 const stamp=Date.now().toString();const email=`test-${stamp}@example.com`;const studentCode=stamp.slice(-12);let id;
 try{
 assert.equal((await request('/me')).status,401);
 assert.equal((await request('/auth/login','POST',{email:'admin@ktx.local',password:'wrong'})).status,401);
 for(const registrationCode of [undefined,'wrong','123'])assert.equal((await request('/auth/register','POST',{name:'Sinh viên kiểm thử',email,studentCode,school:'Trường kiểm thử',gender:'male',password:'Test@2026!',role:'student',registrationCode})).status,400);
 let r=await request('/auth/register','POST',{name:'Sinh viên kiểm thử',email,studentCode,school:'Trường kiểm thử',gender:'male',password:'Test@2026!',role:'student',registrationCode:'456'});assert.equal(r.status,201);
 assert.equal((await request('/auth/register','POST',{name:'Sinh viên kiểm thử',email,studentCode,school:'Trường kiểm thử',gender:'male',password:'Test@2026!',registrationCode:'456'})).status,409);
 r=await request('/auth/login','POST',{email,school:'Trường kiểm thử',gender:'male',password:'Test@2026!'});assert.equal(r.status,200);assert.equal(r.data.user.role,'student');assert.equal(r.data.user.gender,'male');assert.equal(r.data.user.school,'Trường kiểm thử');id=r.data.user.id;const cookie=r.cookie;
 assert.equal((await request('/dashboard','GET',null,cookie)).data.stats,null);
 assert.equal((await request('/me','PATCH',{name:'Sinh viên kiểm thử',phone:'0912345678',role:'admin'},cookie)).status,200);
 r=await request('/me','GET',null,cookie);assert.equal(r.data.user.role,'student');assert.equal(r.data.user.phone,'0912345678');
 assert.equal((await request('/me/password','PATCH',{currentPassword:'wrong',newPassword:'Changed@2026!'},cookie)).status,400);
 assert.equal((await request('/me/password','PATCH',{currentPassword:'Test@2026!',newPassword:'Changed@2026!'},cookie)).status,200);
 assert.equal((await request('/me','GET',null,cookie)).status,401);
 r=await request('/auth/login','POST',{email,password:'Changed@2026!'});assert.equal(r.status,200);
 assert.equal((await request('/auth/logout','POST',{},r.cookie)).status,200);assert.equal((await request('/me','GET',null,r.cookie)).status,401);
 for(const [email,role] of [['admin@ktx.local','admin'],['quanly@ktx.local','manager'],['sinhvien@ktx.local','student']]){r=await request('/auth/login','POST',{email,password:'Ktx@2026!'});assert.equal(r.data.user.role,role);const d=await request('/dashboard','GET',null,r.cookie);assert.equal(d.status,200);assert.equal(d.data.role,role);if(role==='admin')assert.ok(d.data.stats.student>=1);if(role==='manager')assert.equal(d.data.area,'Khu A');await request('/auth/logout','POST',{},r.cookie);}

 const managerEmail='manager-'+email;const rejectedEmail='rejected-'+email;
 assert.equal((await request('/auth/register','POST',{name:'Invalid admin',email:'admin-'+email,school:'Trường kiểm thử',gender:'male',password:'Test@2026!',role:'admin'})).status,400);
 for(const extra of [{area:'Khu A'},{area:'Khu A',registrationCode:'wrong'},{area:'Invalid',registrationCode:'123'}])assert.equal((await request('/auth/register','POST',{name:'Quản lý kiểm thử',email:managerEmail,school:'Trường kiểm thử',gender:'male',password:'Test@2026!',role:'manager',...extra})).status,400);
 r=await request('/auth/register','POST',{name:'Quản lý kiểm thử',email:managerEmail,school:'Trường kiểm thử',gender:'male',password:'Test@2026!',role:'manager',area:'Khu B',registrationCode:'123'});assert.equal(r.status,202);
 assert.equal((await request('/auth/login','POST',{email:managerEmail,school:'Trường kiểm thử',gender:'male',password:'Test@2026!'})).status,401);
 const [pendingUsers]=await pool.execute('SELECT id FROM users WHERE email=?',[managerEmail]);assert.equal(pendingUsers.length,0);
 assert.equal((await request('/auth/register','POST',{name:'Trùng email',email:managerEmail,studentCode:'9999999999',school:'Trường kiểm thử',gender:'male',password:'Test@2026!',registrationCode:'456',role:'student'})).status,409);
 const studentLogin=await request('/auth/login','POST',{email,password:'Changed@2026!'});
 assert.equal((await request('/admin/manager-requests','GET',null,studentLogin.cookie)).status,403);
 const adminLogin=await request('/auth/login','POST',{email:'admin@ktx.local',password:'Ktx@2026!'});
 let list=await request('/admin/manager-requests','GET',null,adminLogin.cookie);const pending=list.data.requests.find(x=>x.email===managerEmail);assert.ok(pending);assert.equal(pending.password_hash,undefined);
 assert.equal((await request('/admin/manager-requests/'+pending.id+'/review','POST',{action:'approve',area:'Khu A'},studentLogin.cookie)).status,403);
 assert.equal(pending.area,'Khu B');
 const results=await Promise.all([1,2].map(()=>request('/admin/manager-requests/'+pending.id+'/review','POST',{action:'approve',area:'Khu A'},adminLogin.cookie)));assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
 r=await request('/auth/login','POST',{email:managerEmail,school:'Trường kiểm thử',gender:'male',password:'Test@2026!'});assert.equal(r.status,200);assert.equal(r.data.user.role,'manager');assert.equal(r.data.user.gender,'male');assert.equal(r.data.user.area,'Khu B');
 assert.equal((await request('/admin/manager-requests','GET',null,r.cookie)).status,403);
 assert.equal((await request('/auth/register','POST',{name:'Quản lý từ chối',email:rejectedEmail,school:'Trường kiểm thử',gender:'male',password:'Test@2026!',role:'manager',area:'Khu B',registrationCode:'123'})).status,202);
 list=await request('/admin/manager-requests','GET',null,adminLogin.cookie);const rejected=list.data.requests.find(x=>x.email===rejectedEmail);
 assert.equal((await request('/admin/manager-requests/'+rejected.id+'/review','POST',{action:'reject'},adminLogin.cookie)).status,200);
 const remaining=await request('/admin/manager-requests','GET',null,adminLogin.cookie);
 assert.ok(remaining.data.requests.every(x=>x.status==='pending'));
 assert.ok(!remaining.data.requests.some(x=>x.id===pending.id||x.id===rejected.id));
 const [history]=await pool.execute('SELECT status FROM manager_requests WHERE id=?',[rejected.id]);assert.equal(history[0].status,'rejected');
 assert.equal((await request('/auth/login','POST',{email:rejectedEmail,school:'Trường kiểm thử',gender:'male',password:'Test@2026!'})).status,401);
 await request('/auth/logout','POST',{},adminLogin.cookie);
 const cross=await fetch(origin+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://example.com'},body:'{}'});assert.equal(cross.status,403);
 }finally{await pool.execute('DELETE FROM users WHERE email IN (?,?,?)',[email,'manager-'+email,'rejected-'+email]);await pool.execute('DELETE FROM manager_requests WHERE email IN (?,?)',['manager-'+email,'rejected-'+email]);await pool.end();}
});
