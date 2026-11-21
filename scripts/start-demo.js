import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { app } from '../src/app.js';
import { pool } from '../src/config/db.js';

const port = Number(process.env.PORT || 3000);
const localBinary = fileURLToPath(new URL('../.tools/cloudflared.exe', import.meta.url));
const binary = process.platform === 'win32' && existsSync(localBinary) ? localBinary : 'cloudflared';
let server, tunnel, stopping = false;

async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  tunnel?.kill();
  if (server?.listening) {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
  await pool.end();
  process.exitCode = code;
}

process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
try {
  await pool.query('SELECT 1');
  // cloudflared connects from this machine and forwards the public HTTPS protocol.
  app.set('trust proxy', 'loopback');
  server = await new Promise((resolve, reject) => {
    const listener = app.listen(port, '127.0.0.1', () => resolve(listener));
    listener.once('error', reject);
  });
  console.log(`Ứng dụng cục bộ: http://localhost:${port}`);
  console.log('Đang tạo link demo HTTPS. Chia sẻ link trycloudflare.com xuất hiện bên dưới.');
  console.log('Giữ MySQL, terminal và kết nối Internet hoạt động. Nhấn Ctrl+C để dừng demo.');
  tunnel = spawn(binary, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], {
    stdio: 'inherit', windowsHide: true,
  });
  tunnel.on('error', async error => {
    console.error(error.code === 'ENOENT'
      ? 'Chưa có cloudflared. Cài công cụ hoặc đặt cloudflared.exe vào thư mục .tools/.'
      : `Không chạy được kết nối demo: ${error.message}`);
    await stop(1);
  });
  tunnel.on('exit', code => { if (!stopping) stop(code || 0); });
} catch (error) {
  console.error(error.code === 'EADDRINUSE'
    ? `Cổng ${port} đang được dùng. Dừng ứng dụng đang chạy trước khi chạy npm run demo.`
    : `Không khởi động được demo: ${error.code || error.message}`);
  await stop(1);
}
