import 'dotenv/config';
import { app } from './src/app.js';

const port = process.env.PORT || 3000;
app.listen(port, '127.0.0.1', err => {
  if (err) {
    console.error('Không thể khởi động máy chủ:', err.message);
    process.exit(1);
  }
  console.log(`KTX Connect: http://localhost:${port}`);
});
