import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
test('Đi qua danh sách chờ rồi quay lại xét duyệt phải khôi phục bộ lọc hồ sơ mới',()=>{
 const context=vm.createContext({user:{role:'manager',area:'Khu A'},esc:String});
 vm.runInContext(fs.readFileSync(new URL('../public/reviews.js',import.meta.url),'utf8'),context);
 const page=status=>vm.runInContext(`reviewsContent(${JSON.stringify(status)})`,context);
 assert.match(page('pending'),/<option value="pending" selected>/);
 assert.match(page('waitlisted'),/<option value="waitlisted" selected>/);
 const returned=page('pending');assert.match(returned,/<option value="pending" selected>/);assert.doesNotMatch(returned,/<option value="waitlisted" selected>/);
 const routing=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');assert.ok(routing.includes("tab==='reviews'?reviewsContent('pending'):tab==='waitlist'?reviewsContent('waitlisted')"));
});
