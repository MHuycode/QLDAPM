import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { app } from '../src/app.js';
import { pool } from '../src/config/db.js';

const root = fileURLToPath(new URL('../', import.meta.url));
let server, child, interrupted = false;

function interrupt(signal) {
  interrupted = true;
  if (child && child.exitCode === null) child.kill(signal);
}
process.on('SIGINT', interrupt);
process.on('SIGTERM', interrupt);

try {
  // The real middleware runs with a new in-memory rate-limit store on every run.
  await pool.query('SELECT id FROM users LIMIT 1');
  server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.once('error', reject);
  });
  if (interrupted) throw Error('Đã dừng kiểm thử.');
  const origin = `http://127.0.0.1:${server.address().port}`;
  console.log(`Máy chủ kiểm thử tạm: ${origin}`);
  const files = (await readdir(path.join(root, 'tests')))
    .filter(name => name.endsWith('.test.js'))
    .sort()
    .map(name => path.join('tests', name));
  if (!files.length) throw Error('Không tìm thấy tệp kiểm thử.');
  const result = await new Promise((resolve, reject) => {
    child = spawn(process.execPath, ['--test', '--test-concurrency=1', ...process.argv.slice(2), ...files], {
      cwd: root,
      env: { ...process.env, TEST_ORIGIN: origin },
      stdio: 'inherit',
      windowsHide: true,
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });
  process.exitCode = interrupted || result.signal ? 130 : result.code ?? 1;
} catch (error) {
  console.error('Không chạy được kiểm thử:', error.code || error.message);
  if (['ECONNREFUSED', 'ER_BAD_DB_ERROR', 'ER_NO_SUCH_TABLE'].includes(error.code)) {
    console.error('Kiểm tra MySQL trong XAMPP, cấu hình .env và chạy npm run db:setup nếu CSDL chưa được khởi tạo.');
  }
  process.exitCode = interrupted ? 130 : 1;
} finally {
  if (server?.listening) {
    const closed = new Promise(resolve => server.close(resolve));
    server.closeAllConnections();
    await closed;
  }
  await pool.end();
  console.log('Đã dừng máy chủ kiểm thử tạm.');
}
