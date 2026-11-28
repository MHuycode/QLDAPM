import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
function browser(hash=''){
 const location={hash};
 const entries=[hash];let position=0;
 const listeners={};
 const context=vm.createContext({
  document:{querySelector:()=>({})},location,
  window:{addEventListener:(name,fn)=>{listeners[name]=fn;}},
  history:{
   pushState:(_state,_title,next)=>{entries.splice(++position);entries.push(next);location.hash=next;},
   replaceState:(_state,_title,next)=>{entries[position]=next;location.hash=next;},
  },
 });
 // Run the real client functions without its network startup request.
 vm.runInContext(source.replace(/^\(async\(\)=>\{.*$/m,''),context);
 vm.runInContext("let rendered=[];renderShell=()=>rendered.push(tab);api=async()=>({stats:{}});",context);
 return {
  run:code=>vm.runInContext(code,context),location,entries,
  back(){if(position>0){location.hash=entries[--position];listeners.hashchange();}},
  forward(){if(position<entries.length-1){location.hash=entries[++position];listeners.hashchange();}},
 };
}

test('Đường dẫn chức năng giữ nguyên khi tải lại và hỗ trợ quay lại/tiến tới',async()=>{
 const page=browser('#/support');
 page.run("user={role:'student'}");
 await page.run('loadDashboard()');
 assert.equal(page.run('tab'),'support');
 assert.equal(page.entries.length,1);
 page.run("navigate('profile');navigate('accommodation')");
 assert.equal(page.location.hash,'#/accommodation');
 page.back();assert.equal(page.run('tab'),'profile');
 page.back();assert.equal(page.run('tab'),'support');
 page.forward();assert.equal(page.run('tab'),'profile');
 const refreshed=browser(page.location.hash);
 refreshed.run("user={role:'student'}");await refreshed.run('loadDashboard()');
 assert.equal(refreshed.run('tab'),'profile');
 page.run("navigate('profile')");assert.equal(page.entries.length,3);
});

test('Link trực tiếp chỉ mở chức năng thuộc vai trò và giữ link trước đăng nhập',async()=>{
 const page=browser('#/reviews');
 page.run('syncRoute()');assert.equal(page.location.hash,'#/reviews');
 page.run("user={role:'manager'}");await page.run('loadDashboard()');
 assert.equal(page.run('tab'),'reviews');
 page.run("navigate('accounts')");assert.equal(page.run('tab'),'home');
 assert.equal(page.location.hash,'#/home');
 page.run("user={role:'admin'};navigate('accounts')");assert.equal(page.run('tab'),'accounts');
 page.run("navigate('reports')");assert.equal(page.run('tab'),'reports');
 page.run("user={role:'manager'};navigate('reports')");assert.equal(page.run('tab'),'home');
 page.run("user={role:'student'};navigate('reviews')");assert.equal(page.run('tab'),'home');
 page.run("navigate('stay-history')");assert.equal(page.run('tab'),'stay-history');
 assert.equal(page.location.hash,'#/stay-history');
 const historyPage=browser('#/stay-history');historyPage.run("user={role:'student'}");await historyPage.run('loadDashboard()');assert.equal(historyPage.run('tab'),'stay-history');
 page.run("user={role:'manager'};navigate('stay-history')");assert.equal(page.run('tab'),'stay-history');
 page.run("user={role:'admin'};navigate('stay-history')");assert.equal(page.run('tab'),'stay-history');
 page.run("navigate('not-a-page')");assert.equal(page.location.hash,'#/home');
 const root=browser();root.run("user={role:'student'}");await root.run('loadDashboard()');
 assert.equal(root.location.hash,'#/home');assert.equal(root.entries.length,1);
});
