import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import { fileURLToPath } from 'node:url';
import { registerRoutes } from './routes/index.js';

export const app = express();

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        imgSrc: ["'self'", 'https:', 'data:'],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
      },
    },
  })
);

app.use(express.json({ limit: '20kb' }));

app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (
    !['GET', 'HEAD'].includes(req.method) &&
    req.headers.origin &&
    req.headers.origin !== `${req.protocol}://${req.get('host')}`
  ) {
    return res.status(403).json({ message: 'Nguồn yêu cầu không hợp lệ.' });
  }
  next();
});

registerRoutes(app);

app.use('/api', (_req, res) => res.status(404).json({ message: 'API không tồn tại.' }));

app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));

app.use((err, _req, res, _next) => {
  console.error(err.code || err.message);
  res.status(503).json({
    message:
      err.code?.startsWith('ER_') || ['ECONNREFUSED', 'ETIMEDOUT'].includes(err.code)
        ? 'Máy chủ không phản hồi. Vui lòng thử lại sau.'
        : 'Có lỗi xử lý. Vui lòng thử lại.',
  });
});
