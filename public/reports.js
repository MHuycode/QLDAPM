let reportVersion=0;
function reportsContent(){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 return `<div class="page-heading"><div><div class="section-tag">THỐNG KÊ VÀ THEO DÕI</div><h1>Báo cáo hệ thống</h1><p class="muted">Tổng hợp tình hình phòng ở, lưu trú và xử lý yêu cầu.</p></div></div>
 <section class="card"><form id="report-filters" class="room-filters">
 <label class="field">Khu ký túc xá<select name="area"><option value="">Tất cả khu</option></select></label>
 <label class="field">Từ ngày<input type="date" name="from" value="${today.slice(0,7)}-01" required></label>
 <label class="field">Đến ngày<input type="date" name="to" value="${today}" required></label>
 <button class="primary" type="submit">Xem báo cáo</button></form>
 <p class="form-error" id="report-error" role="alert"></p></section>
 <div id="report-results" aria-live="polite" aria-busy="true">Đang tải báo cáo…</div>`;
}
function reportCards(items){return `<div class="report-metrics">${items.map(([value,label,color='blue'])=>`<article class="report-metric report-metric-${color}"><span>${label}</span><strong>${esc(value)}</strong></article>`).join('')}</div>`;}
function reportStatusTable(title,group,labels){
 return `<section class="card"><div class="card-heading"><h3>${title}</h3><span class="report-total"><strong>${esc(group.total)}</strong> hồ sơ</span></div>
 <table class="rooms-table report-status-table"><thead><tr><th>Trạng thái hiện tại</th><th>Số lượng</th></tr></thead><tbody>${Object.entries(labels).map(([key,label])=>`<tr><td>${label}</td><td><b>${esc(group.statuses[key]||0)}</b></td></tr>`).join('')}</tbody></table></section>`;
}
async function loadReports(){
 const target=$('#report-results'),form=$('#report-filters');if(!target||!form)return;
 form.onsubmit=e=>{e.preventDefault();loadReports();};
 const version=++reportVersion;target.setAttribute('aria-busy','true');$('#report-error').textContent='';
 const params=new URLSearchParams(new FormData(form));
 try{
  if(form.elements.from.value>form.elements.to.value)throw Error('Ngày bắt đầu không được sau ngày kết thúc.');
  const r=await api('/admin/reports?'+params);
  if(!target.isConnected||version!==reportVersion)return;
  form.elements.area.innerHTML='<option value="">Tất cả khu</option>'+r.areas.map(a=>`<option value="${esc(a.code)}">${esc(a.name)}${a.active?'':' · Ngừng hoạt động'}</option>`).join('');
  form.elements.area.value=r.filters.area;
  const h=r.housing,s=r.residence,a=r.activity;
  target.innerHTML=`<p class="report-updated">Cập nhật lúc ${esc(new Date(r.generatedAt).toLocaleString('vi-VN'))} · ${esc(r.filters.area||'Tất cả khu')}</p>
  <section class="card room-section"><div class="card-heading"><h3>Phòng và chỗ ở hiện tại</h3><span class="report-total"><strong>${esc(h.utilization)}%</strong> sử dụng / giữ</span></div>
  ${reportCards([[h.rooms,'Tổng số phòng'],[h.capacity,'Tổng số chỗ'],[h.occupied,'Chỗ đã sử dụng / giữ','amber'],[h.available,'Chỗ có thể phân','green']])}
  <div class="table-scroll"><table class="rooms-table"><thead><tr><th>Khu</th><th>Phòng</th><th>Tổng chỗ</th><th>Sử dụng / giữ</th><th>Có thể phân</th><th>Tỷ lệ sử dụng / giữ</th><th>Phòng đầy</th><th>Bảo trì</th><th>Ngừng sử dụng</th></tr></thead><tbody>
  ${r.occupancy.map(row=>`<tr><td><b>${esc(row.name)}</b>${row.active?'':'<small>Ngừng hoạt động</small>'}</td><td>${row.rooms}</td><td>${row.capacity}</td><td>${row.occupied}</td><td>${row.available}</td><td><div class="report-utilization"><meter min="0" max="100" value="${row.utilization}" aria-label="Tỷ lệ sử dụng và giữ chỗ ${esc(row.name)}">${row.utilization}%</meter><b>${row.utilization}%</b></div></td><td>${row.full_rooms}</td><td>${row.maintenance_rooms}</td><td>${row.closed_rooms}</td></tr>`).join('')||'<tr><td colspan="9">Chưa có khu ký túc xá.</td></tr>'}</tbody></table></div></section>
  <section class="card room-section"><div class="card-heading"><h3>Lưu trú hiện tại</h3></div>
  ${reportCards([[s.active,'Đang lưu trú','green'],[s.reserved,'Chờ nhận phòng','amber'],[s.overdue,'Đang ở quá hạn','red'],[s.expiring,'Hết hạn trong 30 ngày tới','purple']])}
  </section>
  <section class="report-period-heading"><h2>Hồ sơ và yêu cầu gửi trong kỳ</h2></section>
  <div class="report-panels">${reportStatusTable('Đăng kí chỗ ở',a.applications,{pending:'Chờ xét duyệt',waitlisted:'Danh sách chờ',approved:'Đã duyệt',rejected:'Đã từ chối',cancelled:'Đã rút hồ sơ',completed:'Hoàn tất lưu trú'})}
  ${reportStatusTable('Yêu cầu hỗ trợ',a.support,{submitted:'Đã gửi',in_progress:'Đang xử lý',closed:'Kết thúc',rejected:'Đã từ chối',cancelled:'Đã rút',accepted:'Đã tiếp nhận (dữ liệu cũ)',resolved:'Đã hồi đáp (dữ liệu cũ)'})}</div>
  <section class="card room-section"><div class="card-heading"><h3>Yêu cầu lưu trú</h3><span class="report-total"><strong>${esc(a.stayRequests.total)}</strong> yêu cầu</span></div>
  <div class="table-scroll"><table class="rooms-table"><thead><tr><th>Loại yêu cầu</th><th>Tổng</th><th>Chờ duyệt</th><th>Đã duyệt</th><th>Từ chối</th><th>Đã rút / hủy</th></tr></thead><tbody>${a.stayRequests.kinds.map(k=>`<tr><td>${{transfer:'Chuyển phòng',renew:'Gia hạn',checkout:'Trả / hủy chỗ'}[k.kind]}</td><td><b>${k.total}</b></td><td>${k.pending}</td><td>${k.approved}</td><td>${k.rejected}</td><td>${k.cancelled}</td></tr>`).join('')}</tbody></table></div></section>
  <section class="card room-section"><div class="card-heading"><h3>Số hồ sơ gửi theo tháng</h3></div>
  <div class="table-scroll"><table class="rooms-table"><thead><tr><th>Tháng</th><th>Đăng kí chỗ ở</th><th>Yêu cầu lưu trú</th><th>Yêu cầu hỗ trợ</th></tr></thead><tbody>${r.monthly.map(m=>`<tr><td>${esc(m.month.split('-').reverse().join('/'))}</td><td>${m.applications}</td><td>${m.stayRequests}</td><td>${m.support}</td></tr>`).join('')}</tbody></table></div></section>`;
 }catch(error){if(target.isConnected&&version===reportVersion){$('#report-error').textContent=error.message;target.innerHTML='<div class="empty-state">Không tải được báo cáo. Kiểm tra bộ lọc và thử lại.</div>';}}
 finally{if(target.isConnected&&version===reportVersion)target.setAttribute('aria-busy','false');}
}
