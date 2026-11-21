import {
  staffReviewGuard,
  getStaffApplications,
  getStaffApplicationOptions,
  postStaffApplicationReview,
  postStaffApplicationAssign,
} from '../controllers/review.controller.js';

export function reviewRoutes(app, auth) {
  app.get('/api/staff/applications', auth, staffReviewGuard, getStaffApplications);
  app.get('/api/staff/applications/:id/options', auth, staffReviewGuard, getStaffApplicationOptions);
  app.post('/api/staff/applications/:id/review', auth, staffReviewGuard, postStaffApplicationReview);
  app.post('/api/staff/applications/:id/assign', auth, staffReviewGuard, postStaffApplicationAssign);
}
