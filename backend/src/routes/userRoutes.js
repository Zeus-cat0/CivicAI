const express = require('express');
const {
  createUser,
  getUsers,
  getUserById,
  updateUser,
  deleteUser,
  updateUserPassword,
} = require('../controllers/userController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

const router = express.Router();

// All user routes require a valid JWT
router.use(protect);

// Password update: allowed for the account owner or Admin (requires currentPassword verification)
router.put('/:id/password', updateUserPassword);

// Admin-only CRUD routes
router
  .route('/')
  .get(authorize('Admin'), getUsers)
  .post(authorize('Admin'), createUser);

router
  .route('/:id')
  .get(authorize('Admin'), getUserById)
  .put(authorize('Admin'), updateUser)
  .delete(authorize('Admin'), deleteUser);

module.exports = router;
