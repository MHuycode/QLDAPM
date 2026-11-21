import bcrypt from 'bcryptjs';
import { localDate } from '../src/models/application.model.js';
import { addMonths } from '../src/models/residence.model.js';

export const DEMO_PASSWORD = 'Ktx@2026!';
const normalize = s =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('đ', 'd')
    .replaceAll('Đ', 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

// Synthetic names; never use these source identities in generated student accounts.
const excluded = ['Trần Anh Huy','Trương Mạnh Huy','Võ Nguyễn Kiên Quang','Vũ Đình Hoàn','Vũ Lê Hà Phương','Nguyễn Minh Tâm'].map(normalize).join(' ');
export function buildDemoUsers() {
const users = [
  { name: 'Quản trị viên KTX', email: 'admin@ktx.local', role: 'admin', gender: 'male', area: null, studentCode: null, school: null },
];
const managerNames = ['Nguyễn Minh Anh', 'Trần Quốc Bảo', 'Lê Hoài Phương', 'Phạm Thanh Hà', 'Võ Minh Tuấn'];
for (let i = 1; i <= 5; i++)
  users.push({
    name: managerNames[i - 1],
    email: i === 1 ? 'quanly@ktx.local' : `quanly${String(i).padStart(2, '0')}@ktx.local`,
    role: 'manager',
    gender: i % 2 ? 'male' : 'female',
    area: i <= 3 ? 'Khu A' : 'Khu B',
    studentCode: null,
    school: null,
  });
const surnames = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Phan', 'Đặng', 'Bùi', 'Đỗ', 'Hồ'];
const given = {
  male: ['Khôi', 'Phong', 'Duy', 'Bách', 'Long', 'Thiện', 'Lâm', 'Sơn', 'Khánh', 'Phúc'],
  female: ['Mai', 'Ngân', 'Thư', 'Châu', 'Quỳnh', 'Yến', 'Nhi', 'Hân', 'Ngọc', 'Chi'],
};
const middles = {
  male: ['Gia', 'Đức', 'Minh', 'Quốc', 'Nhật'],
  female: ['Bảo', 'Thanh', 'Ngọc', 'Hoài', 'Thảo'],
};
const usedNames = new Set();
let candidate = 0;
for (let i = 1; i <= 100; i++) {
  const gender = i % 2 ? 'male' : 'female';
  let name;
  do {
    const n = candidate++;
    name = `${surnames[n % 10]} ${middles[gender][Math.floor(n / 10) % 5]} ${given[gender][Math.floor(n / 50) % 10]}`;
    if (candidate > 10000) throw Error('Không tạo đủ tên giả lập.');
  } while (excluded.includes(normalize(name)) || usedNames.has(normalize(name)));
  usedNames.add(normalize(name));
  users.push({
    name,
    email: i === 1 ? 'sinhvien@ktx.local' : `sinhvien${String(i).padStart(3, '0')}@ktx.local`,
    role: 'student',
    gender,
    area: null,
    studentCode: String(26000000 + i),
    school: 'Trường Đại học Bách khoa - ĐHQG TP.HCM',
  });
}
  return users;
}

export async function seedRooms(conn) {
  let created=0, skipped=0, beds=0; const rooms=[];
  for (const block of ['A','B']) {
    const area='Khu '+block;
    await conn.execute('INSERT IGNORE INTO areas(code,name,address) VALUES(?,?,?)',[area,'Khu ký túc xá '+block,'Cơ sở mẫu - '+area]);
    await conn.execute('SELECT code FROM areas WHERE code=? FOR UPDATE',[area]);
    for(let i=0;i<25;i++) {
      const code=block+(Math.floor(i/5)+1)+String(i%5+1).padStart(2,'0');
      const [existing]=await conn.execute('SELECT id FROM rooms WHERE area_code=? AND code=?',[area,code]);
      if(existing.length){skipped++;continue;}
      const capacity=[4,6,8][i%3],gender=(i+(block==='B'?1:0))%2?'female':'male';
      const type=capacity===4?'Phòng 4 người có máy lạnh':capacity===6?'Phòng 6 người tiêu chuẩn':'Phòng 8 người tiết kiệm';
      const status=i===23?'maintenance':i===24?'closed':'available';
      const [result]=await conn.execute('INSERT INTO rooms(area_code,code,gender,room_type,capacity,status) VALUES(?,?,?,?,?,?)',[area,code,gender,type,capacity,status]);
      const room={id:result.insertId,area,code,capacity,gender,type,status,index:i,beds:[]};
      for(let position=1;position<=capacity;position++){
        const [bed]=await conn.execute('INSERT INTO beds(room_id,position) VALUES(?,?)',[room.id,position]);room.beds.push({id:bed.insertId,position});
      }
      rooms.push(room);created++;beds+=capacity;
    }
  }
  return {created,skipped,beds,rooms};
}

export async function ensureStartupAccounts(conn) {
  const samples=buildDemoUsers(),defaults=[samples[0],samples[1],samples[6]];let created=0,passwordHash;
  for(const u of defaults){
    const [rows]=await conn.execute('SELECT id FROM users WHERE email=? OR (? IS NOT NULL AND student_code=?)',[u.email,u.studentCode,u.studentCode]);
    if(rows.length)continue;
    passwordHash??=await bcrypt.hash(DEMO_PASSWORD,12);
    await conn.execute('INSERT INTO users(name,email,student_code,password_hash,role,phone,area,gender,school,eligible) VALUES(?,?,?,?,?,?,?,?,?,1)',[u.name,u.email,u.studentCode,passwordHash,u.role,'',u.area,u.gender,u.school]);created++;
  }
  return created;
}

// Caller owns the transaction. Only use on empty tables, or after an explicit reset.
export async function seedDemoData(conn) {
  const users=buildDemoUsers(),passwordHash=await bcrypt.hash(DEMO_PASSWORD,12);
  const today=localDate(),endDate=addMonths(today,6);
  await conn.execute('INSERT IGNORE INTO areas(code,name,address) VALUES(?,?,?),(?,?,?)', [
    'Khu A',
    'Khu ký túc xá A',
    'Cơ sở mẫu - Khu A',
    'Khu B',
    'Khu ký túc xá B',
    'Cơ sở mẫu - Khu B',
  ]);
  for (const [i, u] of users.entries()) {
    u.phone = '090' + String(1000000 + i);
    const [result] = await conn.execute(
      'INSERT INTO users(name,email,student_code,password_hash,role,phone,area,gender,school,eligible) VALUES(?,?,?,?,?,?,?,?,?,1)',
      [u.name, u.email, u.studentCode, passwordHash, u.role, u.phone, u.area, u.gender, u.school]
    );
    u.id = result.insertId;
  }
  const { rooms } = await seedRooms(conn);
  const queues = {
    male: users.filter(u => u.role === 'student' && u.gender === 'male'),
    female: users.filter(u => u.role === 'student' && u.gender === 'female'),
  };
  let allocated = 0;
  async function allocate(room, count) {
    const reviewer = users.find(u => u.role === 'manager' && u.area === room.area);
    for (const bed of room.beds.slice(0, count)) {
      const u = queues[room.gender].shift();
      if (!u) throw Error('Không đủ sinh viên phù hợp giới tính.');
      const [app] = await conn.execute(
        `INSERT INTO housing_applications(student_id,room_id,area_code,room_code,room_type,student_name,student_code,gender,phone,school,arrival_date,duration_months,status,reviewed_by,reviewed_at,assigned_bed_id,assigned_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,6,'approved',?,NOW(),?,NOW())`,
        [u.id, room.id, room.area, room.code, room.type, u.name, u.studentCode, u.gender, u.phone, u.school, today, reviewer.id, bed.id]
      );
      await conn.execute('UPDATE beds SET student_id=? WHERE id=?', [u.id, bed.id]);
      const [stay] = await conn.execute(
        `INSERT INTO residence_stays(application_id,student_id,bed_id,area_code,room_code,position,room_type,status,start_date,end_date,checked_in_at) VALUES(?,?,?,?,?,?,?,'active',?,?,NOW())`,
        [app.insertId, u.id, bed.id, room.area, room.code, bed.position, room.type, today, endDate]
      );
      await conn.execute(
        "INSERT INTO application_events(application_id,actor_id,action,status,note) VALUES(?,?,'created','pending',?),(?,?,'approve','approved',?)",
        [app.insertId, u.id, 'Hồ sơ giả lập để kiểm thử.', app.insertId, reviewer.id, 'Đã duyệt đúng phòng sinh viên đăng kí.']
      );
      await conn.execute("INSERT INTO residence_events(stay_id,actor_id,action,note,details) VALUES(?,?,'checkin',?,?)", [
        stay.insertId,
        reviewer.id,
        'Dữ liệu giả lập đã nhận phòng.',
        'Nhận phòng ' + room.code + ' · ' + room.area,
      ]);
      Object.assign(u, { room: room.code, residenceArea: room.area });
      allocated++;
    }
  }
  // Per area: three full rooms and two rooms with exactly one vacant bed.
  for (const room of rooms.filter(r => r.index < 5)) await allocate(room, room.index < 3 ? room.capacity : room.capacity - 1);
  // Keep 20 accounts free to exercise the housing-registration flow.
  for (const room of rooms.filter(r => r.index >= 5 && r.status === 'available')) {
    if (allocated >= 80) break;
    await allocate(room, Math.min(2, 80 - allocated));
  }
  const [roles] = await conn.query('SELECT role,COUNT(*) AS total FROM users GROUP BY role');
  const [summary] = await conn.query(
    'SELECT COUNT(DISTINCT r.id) AS rooms,COUNT(b.id) AS beds,COUNT(b.student_id) AS occupied FROM rooms r LEFT JOIN beds b ON b.room_id=r.id'
  );
  const [occupancy] = await conn.query(
    'SELECT r.area_code,r.code,r.capacity,COUNT(b.student_id) AS occupied FROM rooms r LEFT JOIN beds b ON b.room_id=r.id GROUP BY r.id ORDER BY r.area_code,r.code'
  );
  if (
    roles.find(r => r.role === 'student')?.total !== 100 ||
    roles.find(r => r.role === 'manager')?.total !== 5 ||
    roles.find(r => r.role === 'admin')?.total !== 1 ||
    summary[0].rooms !== 50 ||
    summary[0].occupied !== 80
  )
    throw Error('Dữ liệu không đúng số lượng yêu cầu.');
  for (const area of ['Khu A', 'Khu B']) {
    const list = occupancy.filter(r => r.area_code === area);
    if (
      list.length !== 25 ||
      list.filter(r => Number(r.occupied) === r.capacity).length < 3 ||
      list.filter(r => Number(r.occupied) === r.capacity - 1).length < 2
    )
      throw Error('Không đủ phòng đầy/gần đầy trong ' + area);
  }
  const [bad] = await conn.query(
    "SELECT b.id FROM beds b JOIN rooms r ON r.id=b.room_id JOIN users u ON u.id=b.student_id LEFT JOIN residence_stays s ON s.student_id=u.id AND s.bed_id=b.id AND s.status='active' LEFT JOIN housing_applications h ON h.id=s.application_id WHERE u.gender<>r.gender OR s.id IS NULL OR h.status<>'approved' OR h.assigned_bed_id<>b.id"
  );
  if (bad.length) throw Error('Phân phòng không nhất quán.');

  return {users,summary:summary[0],occupancy};
}
