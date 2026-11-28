import { listHistoryStudents, getHistoryStudent, historyAreas } from '../models/stay-history.model.js';

export async function getHistoryStudents(req,res) {
  const {q='',area='',status='',page='1'} = req.query;
  if ([q,area,status,page].some(v=>typeof v!=='string') || q.length>100 || area.length>30 ||
      !['','active','reserved','ended'].includes(status) || !/^\d{1,6}$/.test(page) || Number(page)<1) {
    return res.status(400).json({message:'Bộ lọc lịch sử lưu trú không hợp lệ.'});
  }
  if (req.user.role==='manager' && (!req.user.area || (area && area!==req.user.area))) {
    return res.status(403).json({message:'Chỉ được tra cứu lịch sử trong khu phụ trách.'});
  }
  const scope = req.user.role==='manager' ? req.user.area : null;
  const data = await listHistoryStudents({area:scope ?? (area||null),q:q.trim(),status,page:Number(page),pageSize:20});
  res.json({...data,areas:await historyAreas(scope)});
}

export async function getHistoryDetails(req,res) {
  if (!/^\d+$/.test(req.params.studentId) || !Number.isSafeInteger(Number(req.params.studentId)) || Number(req.params.studentId)<1) {
    return res.status(400).json({message:'Mã sinh viên không hợp lệ.'});
  }
  if (req.user.role==='manager' && !req.user.area) return res.status(403).json({message:'Tài khoản chưa được phân khu phụ trách.'});
  const data = await getHistoryStudent(Number(req.params.studentId),req.user.role==='manager' ? req.user.area : null);
  if (!data) return res.status(404).json({message:'Không tìm thấy lịch sử lưu trú trong phạm vi được phép.'});
  res.json(data);
}
