import { auth, adminOnly } from '../middlewares/auth.middleware.js';
import { authRoutes } from './auth.routes.js';
import { accountRoutes } from './account.routes.js';
import { housingRoutes } from './housing.routes.js';
import { applicationRoutes } from './application.routes.js';
import { reviewRoutes } from './review.routes.js';
import { residenceRoutes } from './residence.routes.js';
import { supportRoutes } from './support.routes.js';
import { stayRequestRoutes } from './stay-request.routes.js';
import { requestVisibilityRoutes } from './request-visibility.routes.js';
import { reportRoutes } from './report.routes.js';

export function registerRoutes(app) {
  authRoutes(app);
  accountRoutes(app, auth, adminOnly);
  housingRoutes(app, auth, adminOnly);
  applicationRoutes(app, auth);
  reviewRoutes(app, auth);
  residenceRoutes(app, auth);
  supportRoutes(app, auth);
  stayRequestRoutes(app, auth);
  requestVisibilityRoutes(app, auth);
  reportRoutes(app, auth, adminOnly);
}
