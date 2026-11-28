import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('Lịch sử sinh viên nhóm diễn biến theo đợt lưu trú và escape nội dung',()=>{
 const context=vm.createContext({esc:value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')});
 for(const file of ['residence.js','stay-history.js'])vm.runInContext(fs.readFileSync(new URL('../public/'+file,import.meta.url),'utf8'),context);
 const stays=[{id:1,room_code:'A102',area_code:'Khu A',room_type:'Test',status:'ended',start_date:'2026-01-01',end_date:'2026-06-01',checked_in_at:'2026-01-01T00:00:00Z',checked_out_at:'2026-06-01T00:00:00Z'},{id:2,room_code:'B201',area_code:'Khu B',room_type:'Test',status:'reserved',start_date:'2026-07-01',end_date:'2026-12-01'}];
 const events=[{stay_id:1,action:'transfer',details:'A101 → A102',note:'<script>alert(1)</script>',actor_name:'Manager',created_at:'2026-03-01T00:00:00Z'},{stay_id:1,action:'checkout',details:'Đã trả phòng A102',created_at:'2026-06-01T00:00:00Z'}];
 context.stays=stays;context.events=events;
 const html=vm.runInContext('renderStudentStayHistory(stays,events)',context);
 assert.match(html,/Phòng A102/);assert.match(html,/A101 → A102/);assert.match(html,/Trả \/ hủy chỗ/);
 assert.match(html,/Đã trả \/ hủy chỗ/);assert.match(html,/Chờ nhận phòng/);assert.match(html,/2 thao tác/);
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>|#\d+|data-delete/);
 assert.match(html,/Chưa có thao tác lưu trú được ghi nhận/);
 assert.match(vm.runInContext('renderStudentStayHistory([],[])',context),/Chưa có lịch sử lưu trú/);
});

test('Danh sách và chi tiết lịch sử cho nhân viên hiển thị dữ liệu và escape tên sinh viên',async()=>{
 const target={isConnected:true,innerHTML:'',setAttribute(){},querySelectorAll:()=>[]};
 const form={elements:{area:{value:''}},onsubmit:null};
 const nodes={'#stay-history-list':target,'#staff-history-filters':form,'#stay-history-error':{textContent:''},'#history-prev':{},'#history-next':{}};
 const close={};const dialog={isConnected:true,open:false,innerHTML:'',querySelector:()=>close,showModal(){this.open=true;},close(){this.open=false;}};nodes['#staff-history-dialog']=dialog;
 const urls=[];
 const context=vm.createContext({URLSearchParams,user:{role:'admin'},$:selector=>nodes[selector],esc:value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),FormData:class{*[Symbol.iterator](){yield ['q','Test'];yield ['area',''];yield ['status',''];}},api:async url=>{
  urls.push(url);
  if(url.endsWith('/1'))return {student:{id:1,name:'<img src=x>',student_code:'12345'},stays:[{id:1,room_code:'A101',area_code:'A',room_type:'Test',status:'ended',start_date:'2026-01-01',end_date:'2026-06-01'}],events:[]};
  return {students:[{id:1,name:'<img src=x>',student_code:'12345',stay_count:2,room_code:'A101',area_code:'A',status:'ended'}],areas:[{code:'A',name:'Khu A'}],total:21,page:2,pageSize:20};
 }});
 for(const file of ['residence.js','stay-history.js'])vm.runInContext(fs.readFileSync(new URL('../public/'+file,import.meta.url),'utf8'),context);
 await vm.runInContext('loadStayHistory(2)',context);
 assert.match(urls[0],/page=2/);assert.match(target.innerHTML,/Chi tiết/);assert.match(target.innerHTML,/Trang 2 \/ 2/);assert.match(target.innerHTML,/&lt;img/);assert.doesNotMatch(target.innerHTML,/<img|undefined|NaN/);
 assert.equal(typeof nodes['#history-prev'].onclick,'function');
 await vm.runInContext('openStaffStayHistory(1)',context);
 assert.ok(dialog.open);assert.match(dialog.innerHTML,/MSSV 12345/);assert.match(dialog.innerHTML,/Phòng A101/);assert.doesNotMatch(dialog.innerHTML,/<img/);
 close.onclick();assert.equal(dialog.open,false);
});
