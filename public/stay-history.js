let stayHistoryVersion=0;
function stayHistoryContent(){
 if(user.role!=='student')return staffStayHistoryContent();
 return `<div class="page-heading"><div><div class="section-tag">HÀNH TRÌNH NỘI TRÚ</div><h1>Lịch sử lưu trú</h1></div><button id="refresh-stay-history" class="white-btn">Làm mới</button></div><section class="card"><p id="stay-history-error" class="form-error" role="alert"></p><div id="stay-history-list" aria-live="polite" aria-busy="true">Đang tải lịch sử lưu trú…</div></section>`;
}
function stayHistoryDate(value,time=false){
 if(!value)return 'Chưa có';
 return time?new Date(value).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):value.split('-').reverse().join('/');
}
function renderStudentStayHistory(stays,events){
 if(!stays.length)return '<div class="empty-state"><h3>Chưa có lịch sử lưu trú</h3><p>Lịch sử sẽ xuất hiện khi bạn được duyệt chỗ ở.</p></div>';
 const grouped=new Map();
 for(const event of events){if(!grouped.has(event.stay_id))grouped.set(event.stay_id,[]);grouped.get(event.stay_id).push(event);}
 return stays.map(s=>{
  const history=grouped.get(s.id)||[];
  return `<article class="stay-history-record"><div class="card-heading"><h3>Phòng ${esc(s.room_code)} · ${esc(s.area_code)}</h3>${stayStatusBadge(s.status)}</div>
  <dl><dt>Loại phòng</dt><dd>${esc(s.room_type)}</dd><dt>Thời hạn ${s.status==='reserved'?'dự kiến':''}</dt><dd>${esc(stayHistoryDate(s.start_date))} → ${esc(stayHistoryDate(s.end_date))}</dd><dt>Ngày nhận phòng</dt><dd>${s.checked_in_at?esc(stayHistoryDate(s.checked_in_at,true)):'Chưa nhận phòng'}</dd><dt>Ngày trả / hủy chỗ</dt><dd>${s.checked_out_at?esc(stayHistoryDate(s.checked_out_at,true)):'Chưa trả / hủy chỗ'}</dd></dl>
  <details class="stay-history-details" open><summary>Diễn biến lưu trú${history.length?' · '+history.length+' thao tác':''}</summary><div class="stay-history-events">${history.length?renderStayEvents(history):'<p class="muted">Chưa có thao tác lưu trú được ghi nhận.</p>'}</div></details></article>`;
 }).join('');
}
async function loadStayHistory(page=1){
 if(user.role!=='student')return loadStaffStayHistory(page);
 const target=$('#stay-history-list');if(!target)return;
 const version=++stayHistoryVersion;
 $('#refresh-stay-history').onclick=()=>loadStayHistory();
 $('#stay-history-error').textContent='';target.setAttribute('aria-busy','true');
 try{
  const data=await api('/student/stays/history');
  if(!target.isConnected||version!==stayHistoryVersion)return;
  target.innerHTML=renderStudentStayHistory(data.stays,data.events);
 }catch(error){if(target.isConnected&&version===stayHistoryVersion){$('#stay-history-error').textContent=error.message;target.innerHTML='<div class="empty-state">Không tải được lịch sử lưu trú. Vui lòng thử lại.</div>';}}
 finally{if(target.isConnected&&version===stayHistoryVersion)target.setAttribute('aria-busy','false');}
}

function staffStayHistoryContent(){
 return `<div class="page-heading"><div><div class="section-tag">TRA CỨU LƯU TRÚ</div><h1>Lịch sử lưu trú sinh viên</h1></div></div>
 <section class="card"><form id="staff-history-filters" class="room-filters">
 <label class="field">Sinh viên<input name="q" maxlength="100" placeholder="Họ tên hoặc MSSV"></label>
 <label class="field">Khu ký túc xá<select name="area"><option value="">${user.role==='manager'?esc(user.area||'Chưa phân khu'):'Tất cả khu'}</option></select></label>
 <label class="field">Có đợt lưu trú<select name="status"><option value="">Tất cả trạng thái</option><option value="reserved">Chờ nhận phòng</option><option value="active">Đang lưu trú</option><option value="ended">Đã trả / hủy chỗ</option></select></label>
 <button class="primary" type="submit">Lọc danh sách</button></form>
 <p id="stay-history-error" class="form-error" role="alert"></p><div id="stay-history-list" aria-live="polite" aria-busy="true">Đang tải danh sách sinh viên…</div></section>
 <dialog id="staff-history-dialog" class="housing-dialog stay-history-dialog"></dialog>`;
}

async function loadStaffStayHistory(page=1){
 const target=$('#stay-history-list'),form=$('#staff-history-filters');if(!target||!form)return;
 form.onsubmit=e=>{e.preventDefault();loadStaffStayHistory(1);};
 const params=new URLSearchParams(new FormData(form));params.set('page',page);
 const version=++stayHistoryVersion;target.setAttribute('aria-busy','true');$('#stay-history-error').textContent='';
 try{
  const data=await api('/staff/stay-history/students?'+params);
  if(!target.isConnected||version!==stayHistoryVersion)return;
  const selected=form.elements.area.value;
  form.elements.area.innerHTML=(user.role==='admin'?'<option value="">Tất cả khu</option>':'')+data.areas.map(a=>`<option value="${esc(a.code)}">${esc(a.name)}</option>`).join('');
  if(user.role==='admin')form.elements.area.value=selected;
  const pages=Math.max(1,Math.ceil(data.total/data.pageSize));
  target.innerHTML=`<div class="room-summary">${data.total} sinh viên có lịch sử lưu trú</div>`+(data.students.length?`<div class="table-scroll"><table class="rooms-table"><thead><tr><th>Sinh viên</th><th>Số đợt lưu trú</th><th>Phòng gần nhất</th><th>Trạng thái gần nhất</th><th>Thao tác</th></tr></thead><tbody>${data.students.map(s=>`<tr><td><b>${esc(s.name)}</b><small>MSSV ${esc(s.student_code||'Chưa có')}${s.deleted_at?' · Tài khoản đã xóa':''}</small></td><td>${s.stay_count}</td><td>${esc(s.room_code)}<small>${esc(s.area_code)}</small></td><td>${stayStatusBadge(s.status)}</td><td><button class="text-btn" data-history-student="${s.id}">Chi tiết</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty-state"><h3>Không có sinh viên phù hợp</h3><p>Thử thay đổi bộ lọc.</p></div>')+`<div class="account-pagination"><button class="white-btn" id="history-prev" ${data.page<=1?'disabled':''}>Trước</button><span>Trang ${data.page} / ${pages}</span><button class="white-btn" id="history-next" ${data.page>=pages?'disabled':''}>Sau</button></div>`;
  target.querySelectorAll('[data-history-student]').forEach(b=>b.onclick=()=>openStaffStayHistory(Number(b.dataset.historyStudent)));
  $('#history-prev').onclick=()=>loadStaffStayHistory(data.page-1);$('#history-next').onclick=()=>loadStaffStayHistory(data.page+1);
 }catch(error){if(target.isConnected&&version===stayHistoryVersion){$('#stay-history-error').textContent=error.message;target.innerHTML='<div class="empty-state">Không tải được danh sách sinh viên.</div>';}}
 finally{if(target.isConnected&&version===stayHistoryVersion)target.setAttribute('aria-busy','false');}
}

let stayHistoryDetailVersion=0;
async function openStaffStayHistory(studentId){
 const d=$('#staff-history-dialog');if(!d)return;
 const version=++stayHistoryDetailVersion;
 d.innerHTML='<div class="card-heading"><h3>Lịch sử lưu trú</h3><button data-close aria-label="Đóng">✕</button></div><p>Đang tải lịch sử…</p>';
 d.querySelector('[data-close]').onclick=()=>d.close();if(!d.open)d.showModal();
 try{
  const data=await api('/staff/stay-history/students/'+studentId);
  if(!d.isConnected||!d.open||version!==stayHistoryDetailVersion)return;
  d.innerHTML=`<div class="card-heading"><div><h3>Lịch sử lưu trú · ${esc(data.student.name)}</h3><p class="muted">MSSV ${esc(data.student.student_code||'Chưa có')}</p></div><button data-close aria-label="Đóng">✕</button></div>${renderStudentStayHistory(data.stays,data.events)}`;
  d.querySelector('[data-close]').onclick=()=>d.close();
 }catch(error){if(d.isConnected&&d.open&&version===stayHistoryDetailVersion){d.innerHTML='<p class="form-error" role="alert"></p><button data-close>Đóng</button>';d.querySelector('.form-error').textContent=error.message;d.querySelector('[data-close]').onclick=()=>d.close();}}
}
