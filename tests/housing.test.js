import test from 'node:test';
import assert from 'node:assert/strict';
import {pool} from '../src/config/db.js';
const origin=process.env.TEST_ORIGIN||'http://localhost:3000';
async function api(path,method='GET',body,cookie){const r=await fetch(origin+'/api'+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
test('Khu, phòng, chỗ ở: phân quyền theo khu và bảo vệ phòng có người',async()=>{
 const stamp=Date.now().toString(),area='Test_'+stamp,code='T'+stamp;let studentId;const ids=[];
 try{
 const admin=(await api('/auth/login','POST',{email:'admin@ktx.local',password:'Ktx@2026!'})).cookie;
 const manager=(await api('/auth/login','POST',{email:'quanly@ktx.local',password:'Ktx@2026!'})).cookie;
 const student=(await api('/auth/login','POST',{email:'sinhvien@ktx.local',password:'Ktx@2026!'})).cookie;
 assert.equal((await api('/rooms')).status,401);assert.equal((await api('/rooms','GET',null,student)).status,403);
 assert.equal((await api('/areas','POST',{code:area,name:'Khu kiểm thử',address:'',active:true},manager)).status,403);
 assert.equal((await api('/areas','POST',{code:area,name:'Khu kiểm thử',address:'',active:true},admin)).status,201);
 assert.equal((await api('/areas','POST',{code:area,name:'Khu trùng',address:'',active:true},admin)).status,409);
 assert.ok((await api('/public/areas')).data.areas.some(a=>a.code===area));
 const body={areaCode:'Khu A',code,gender:'male',roomType:'Tiêu chuẩn',capacity:4,status:'available'};
 assert.equal((await api('/rooms','POST',{...body,capacity:0},manager)).status,400);
 let r=await api('/rooms','POST',body,manager);assert.equal(r.status,201);const aId=r.data.id;ids.push(aId);
 assert.equal((await api('/rooms','POST',body,manager)).status,409);
 r=await api('/rooms','POST',{...body,areaCode:'Khu B'},admin);assert.equal(r.status,201);const bId=r.data.id;ids.push(bId);
 assert.equal((await api('/rooms','POST',{...body,areaCode:'Khu B',code:code+'X'},manager)).status,403);
 assert.equal((await api('/rooms/'+bId,'PATCH',{...body,areaCode:'Khu B'},manager)).status,403);
 assert.equal((await api('/rooms/'+bId,'DELETE',null,manager)).status,403);
 assert.deepEqual((await api('/rooms?area=Khu%20B','GET',null,manager)).data.rooms,[]);
 r=await api('/rooms?q='+code+'&gender=male&status=available','GET',null,manager);assert.equal(r.data.rooms.length,1);assert.equal(r.data.rooms[0].available,4);assert.equal(r.data.rooms[0].bed_count,4);
 assert.equal((await api('/rooms/'+aId,'PATCH',{...body,capacity:6},manager)).status,200);
 let [beds]=await pool.execute('SELECT * FROM beds WHERE room_id=?',[aId]);assert.equal(beds.length,6);
 const [created]=await pool.execute("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'student')",['Test housing','housing-'+stamp+'@example.com','not-a-login']);studentId=created.insertId;
 await pool.execute('UPDATE beds SET student_id=? WHERE id=?',[studentId,beds[beds.length-1].id]);
 for(const change of [{capacity:0},{gender:'female'},{roomType:'Khác'},{status:'maintenance'}])assert.ok([400,409].includes((await api('/rooms/'+aId,'PATCH',{...body,...change},manager)).status));
 assert.equal((await api('/rooms/'+aId,'DELETE',null,admin)).status,409);
 assert.equal((await api('/rooms/'+aId,'PATCH',{...body,capacity:1},manager)).status,200);
 [beds]=await pool.execute('SELECT * FROM beds WHERE room_id=?',[aId]);assert.equal(beds.length,1);assert.equal(beds[0].student_id,studentId);
 r=await api('/rooms?q='+code,'GET',null,manager);assert.equal(r.data.rooms[0].occupied,1);assert.equal(r.data.rooms[0].available,0);
 const overview=await api('/dashboard','GET',null,manager);assert.equal(overview.status,200);assert.ok(Number(overview.data.housing.occupied)>=1);assert.ok(Number(overview.data.housing.rooms)>=1);
 assert.equal((await api('/areas/Khu%20A','PATCH',{name:'Khu A',address:'',active:false},admin)).status,409);
 await pool.execute('UPDATE beds SET student_id=NULL WHERE room_id=?',[aId]);
 assert.equal((await api('/rooms/'+aId,'PATCH',{...body,status:'maintenance'},manager)).status,200);
 assert.equal((await api('/rooms?q='+code,'GET',null,manager)).data.rooms[0].available,0);
 assert.equal((await api('/areas/'+area,'PATCH',{name:'Tên khu mới',address:'Địa chỉ mới',active:false},admin)).status,200);
 assert.ok(!(await api('/public/areas')).data.areas.some(a=>a.code===area));
 assert.equal((await api('/rooms','POST',{...body,areaCode:area},admin)).status,409);
 assert.equal((await api('/rooms/'+aId,'DELETE',null,manager)).status,200);
 for(const cookie of [admin,manager,student])await api('/auth/logout','POST',{},cookie);
 }finally{
 for(const id of ids){await pool.execute('UPDATE beds SET student_id=NULL WHERE room_id=?',[id]);await pool.execute('DELETE FROM rooms WHERE id=?',[id]);}
 if(studentId)await pool.execute('DELETE FROM users WHERE id=?',[studentId]);await pool.execute('DELETE FROM areas WHERE code=?',[area]);await pool.end();
 }
});
