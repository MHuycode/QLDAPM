import {
  staffHousingGuard,
  getPublicAreas,
  getAreas,
  postArea,
  patchArea,
  getRooms,
  getRoomStudents,
  saveRoom,
  deleteRoom,
} from '../controllers/housing.controller.js';

export function housingRoutes(app, auth, adminOnly) {
  app.get('/api/public/areas', getPublicAreas);
  app.get('/api/areas', auth, staffHousingGuard, getAreas);
  app.post('/api/areas', auth, adminOnly, postArea);
  app.patch('/api/areas/:code', auth, adminOnly, patchArea);
  app.get('/api/rooms', auth, staffHousingGuard, getRooms);
  app.get('/api/rooms/:id/students', auth, staffHousingGuard, getRoomStudents);
  app.post('/api/rooms', auth, staffHousingGuard, saveRoom);
  app.patch('/api/rooms/:id', auth, staffHousingGuard, saveRoom);
  app.delete('/api/rooms/:id', auth, staffHousingGuard, deleteRoom);
}
