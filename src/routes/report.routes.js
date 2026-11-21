import { getReport } from '../controllers/report.controller.js';

export function reportRoutes(app,auth,adminOnly) {
  app.get('/api/admin/reports',auth,adminOnly,getReport);
}
