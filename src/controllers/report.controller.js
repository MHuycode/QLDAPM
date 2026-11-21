import { localDate } from '../models/application.model.js';
import { getSystemReport } from '../models/report.model.js';

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value<'1000-01-01' || value>'9998-12-31') return false;
  const date = new Date(value+'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10)===value;
}

export async function getReport(req,res) {
  const today = localDate();
  const from = req.query.from ?? today.slice(0,7)+'-01';
  const to = req.query.to ?? today;
  const area = req.query.area ?? '';
  if (typeof area!=='string' || area.length>30 || !validDate(from) || !validDate(to) || from>to ||
      (Date.parse(to)-Date.parse(from))/86400000>365) {
    return res.status(400).json({message:'Chọn khu hợp lệ và khoảng ngày không quá 366 ngày, ngày bắt đầu không sau ngày kết thúc.'});
  }
  const report = await getSystemReport({area,from,to,today});
  if (!report) return res.status(404).json({message:'Khu ký túc xá không tồn tại.'});
  res.json(report);
}
