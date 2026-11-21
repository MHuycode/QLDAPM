import {
  visibilityRouteDefinitions,
  createDeleteListEntryController,
} from '../controllers/request-visibility.controller.js';

export function requestVisibilityRoutes(app, auth) {
  for (const type of visibilityRouteDefinitions) {
    app.delete(type.route, auth, createDeleteListEntryController(type));
  }
}
