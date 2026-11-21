import test from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../src/config/db.js';
import fs from 'node:fs';
import vm from 'node:vm';
const origin=process.env.TEST_ORIGIN||'http://localhost:3000';
async function api(path,cookie,body){
 const res=await fetch(origin+'/api'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {status:res.status,data:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]};
}
test('Báo cáo admin: quyền, khu, khoảng ngày, sức chứa và lịch sử đã ẩn',async()=>{
 const stamp=Date.now(),area='RptA_'+stamp,other='RptB_'+stamp;const users=[],rooms=[],apps=[],stays=[],tickets=[],requests=[];const cookies=[];
 try{
  for(const email of ['admin@ktx.local','quanly@ktx.local','sinhvien@ktx.local']){
   const login=await api('/auth/login',null,{email,password:'Ktx@2026!'});assert.equal(login.status,200);cookies.push(login.cookie);
  }
  const [admin,manager,student]=cookies;
  assert.equal((await api('/admin/reports')).status,401);
  assert.equal((await api('/admin/reports',manager)).status,403);
  assert.equal((await api('/admin/reports',student)).status,403);
  for(const code of [area,other])await pool.execute('INSERT INTO areas(code,name,address) VALUES(?,?,?)',[code,code,'Test']);
  for(const [index,code] of [area,other].entries()){
   const [u]=await pool.execute("INSERT INTO users(name,email,password_hash,role,gender) VALUES(?,?,'no-login','student','male')",['Report test','report-'+stamp+'-'+index+'@example.com']);users.push(u.insertId);
   const [r]=await pool.execute("INSERT INTO rooms(area_code,code,gender,room_type,capacity,status) VALUES(?,?,'male','Test',4,'available')",[code,'R'+index]);rooms.push(r.insertId);
   const [bed]=await pool.execute('INSERT INTO beds(room_id,position,student_id) VALUES(?,1,?)',[r.insertId,index===0?u.insertId:null]);
   const [app]=await pool.execute("INSERT INTO housing_applications(student_id,room_id,area_code,room_code,room_type,student_name,student_code,gender,phone,school,arrival_date,duration_months,status,created_at) VALUES(?,?,?,?,'Test','Report student',?,'male','','Test school','2024-02-01',6,?,'2024-02-29 23:59:59')",[u.insertId,r.insertId,code,'R'+index,String(stamp)+index,index===0?'approved':'cancelled']);apps.push(app.insertId);
   const [stay]=await pool.execute("INSERT INTO residence_stays(application_id,student_id,bed_id,area_code,room_code,position,room_type,status,start_date,end_date) VALUES(?,?,?,?,?,1,'Test','active','2024-02-01','2024-08-01')",[app.insertId,u.insertId,index===0?bed.insertId:null,code,'R'+index]);stays.push(stay.insertId);
   const [ticket]=await pool.execute("INSERT INTO support_tickets(student_id,stay_id,area_code,room_code,category,title,description,status,departed_at,created_at) VALUES(?,?,?,?,'repair','Report test','Test',?,NOW(),'2024-02-10')",[u.insertId,stay.insertId,code,'R'+index,index===0?'closed':'submitted']);tickets.push(ticket.insertId);
   const [request]=await pool.execute("INSERT INTO stay_requests(stay_id,student_id,area_code,kind,months,source_bed_id,source_end_date,reason,status,created_at) VALUES(?,?,?,'renew',2,?,'2024-08-01','Report test','approved','2024-02-15')",[stay.insertId,u.insertId,code,bed.insertId]);requests.push(request.insertId);
  }
  const [maintenance]=await pool.execute("INSERT INTO rooms(area_code,code,gender,room_type,capacity,status) VALUES(?,'M1','male','Test',2,'maintenance')",[area]);rooms.push(maintenance.insertId);
  const [hiddenAdmin]=await pool.execute("SELECT id FROM users WHERE email='admin@ktx.local'");
  await pool.execute('INSERT INTO application_hidden(user_id,application_id) VALUES(?,?)',[hiddenAdmin[0].id,apps[0]]);
  await pool.execute('INSERT INTO support_hidden(user_id,ticket_id) VALUES(?,?)',[hiddenAdmin[0].id,tickets[0]]);
  for(const date of ['2024-02-01 00:00:00','2024-03-01 00:00:00']){
   const [app]=await pool.execute("INSERT INTO housing_applications(student_id,room_id,area_code,room_code,room_type,student_name,student_code,gender,phone,school,arrival_date,duration_months,status,created_at) VALUES(?,?,?,'R0','Test','Report student','12345','male','','Test school','2024-02-01',6,'rejected',?)",[users[0],rooms[0],area,date]);apps.push(app.insertId);
  }
  const query='/admin/reports?from=2024-02-01&to=2024-02-29&area=';
  const result=await api(query+encodeURIComponent(area),admin);assert.equal(result.status,200);
  const r=result.data;
  assert.deepEqual(r.housing,{rooms:2,capacity:6,occupied:1,available:3,open_rooms:1,maintenance_rooms:1,closed_rooms:0,full_rooms:0,utilization:16.7});
  assert.equal(r.occupancy.length,1);assert.equal(r.residence.active,1);assert.equal(r.residence.overdue,1);
  assert.deepEqual(r.activity.applications,{total:2,statuses:{approved:1,rejected:1}});
  assert.equal(r.activity.support.total,1);assert.equal(r.activity.support.statuses.closed,1);
  assert.equal(r.activity.stayRequests.kinds.find(k=>k.kind==='renew').approved,1);
  assert.deepEqual(r.monthly,[{month:'2024-02',applications:2,stayRequests:1,support:1}]);
  // Exercise the actual client renderer with the API response, including escaping.
  const view=structuredClone(r);view.occupancy[0].name='<img src=x onerror=alert(1)>';
  const target={isConnected:true,innerHTML:'',setAttribute(){}};
  const form={elements:{from:{value:'2024-02-01'},to:{value:'2024-02-29'},area:{value:area}}};
  const error={textContent:''};
  const context=vm.createContext({URLSearchParams,Intl,Date,FormData:class{*[Symbol.iterator](){yield ['area',area];}},api:async()=>view,$:selector=>({'#report-results':target,'#report-filters':form,'#report-error':error}[selector]),esc:value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')});
  vm.runInContext(fs.readFileSync(new URL('../public/reports.js',import.meta.url),'utf8'),context);
  await vm.runInContext('loadReports()',context);
  assert.equal(error.textContent,'');assert.match(target.innerHTML,/Phòng và chỗ ở hiện tại/);assert.match(target.innerHTML,/&lt;img/);assert.doesNotMatch(target.innerHTML,/<img|NaN|undefined/);
  const b=(await api(query+encodeURIComponent(other),admin)).data;
  assert.equal(b.housing.rooms,1);assert.equal(b.housing.occupied,0);assert.equal(b.activity.applications.statuses.cancelled,1);assert.equal(b.activity.support.statuses.submitted,1);
  const empty=(await api('/admin/reports?from=2020-01-01&to=2020-01-31&area='+encodeURIComponent(area),admin)).data;
  assert.equal(empty.activity.applications.total,0);assert.equal(empty.housing.occupied,1);
  const all=await api('/admin/reports',admin);assert.equal(all.status,200);assert.ok(all.data.housing.rooms>=3);
  for(const filter of ['from=2024-02-30','from=2024-03-01&to=2024-02-29','from=2020-01-01&to=2024-01-01','from=2024-01-01&from=2024-02-01','area=A&area=B'])assert.equal((await api('/admin/reports?'+filter,admin)).status,400,filter);
  assert.equal((await api(query+encodeURIComponent("' OR 1=1 --"),admin)).status,404);
 }finally{
  for(const id of tickets)await pool.execute('DELETE FROM support_tickets WHERE id=?',[id]);
  for(const id of requests)await pool.execute('DELETE FROM stay_requests WHERE id=?',[id]);
  for(const id of stays)await pool.execute('DELETE FROM residence_stays WHERE id=?',[id]);
  for(const id of apps)await pool.execute('DELETE FROM housing_applications WHERE id=?',[id]);
  for(const id of rooms)await pool.execute('DELETE FROM rooms WHERE id=?',[id]);
  for(const id of users)await pool.execute('DELETE FROM users WHERE id=?',[id]);
  for(const code of [area,other])await pool.execute('DELETE FROM areas WHERE code=?',[code]);
  for(const cookie of cookies)await api('/auth/logout',cookie,{});
  await pool.end();
 }
});
