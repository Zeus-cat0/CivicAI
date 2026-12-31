const mongoose = require('mongoose');
const User = require('../models/User');
const { validatePasswordStrength } = require('./authController');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ALLOWED_ROLES = ['Admin', 'Inspector'];
const ALLOWED_STATUSES = ['Active', 'Inactive'];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const ensureValidObjectId = (id, res) => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400).json({
      success: false,
      message: 'Invalid user ID format.',
    });
    return false;
  }
  return true;
};

const getUserStats = async () => {
  const [result] = await User.aggregate([
    {
      $group: {
        _id: null,
        totalUsers: { $sum: 1 },
        totalAdmins: {
          $sum: { $cond: [{ $eq: ['$role', 'Admin'] }, 1, 0] },
        },
        totalInspectors: {
          $sum: { $cond: [{ $eq: ['$role', 'Inspector'] }, 1, 0] },
        },
        activeUsers: {
          $sum: { $cond: [{ $eq: ['$status', 'Active'] }, 1, 0] },
        },
        inactiveUsers: {
          $sum: { $cond: [{ $eq: ['$status', 'Inactive'] }, 1, 0] },
        },
      },
    },
  ]);

  return (
    result || {
      totalUsers: 0,
      totalAdmins: 0,
      totalInspectors: 0,
      activeUsers: 0,
      inactiveUsers: 0,
    }
  );
};

/**
 * @desc    Create a new user (Admin only)
 * @route   POST /api/users
 * @access  Private/Admin
 */
const createUser = async (req, res, next) => {
  try {
    const fullName = typeof req.body.fullName === 'string' ? req.body.fullName.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = req.body.password;
    const confirmPassword = req.body.confirmPassword;
    const phone = typeof req.body.phone === 'string' ? req.body.phone.trim() : '';
    const role = req.body.role || 'Inspector';
    const status = req.body.status || 'Active';

    if (!fullName || fullName.length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Full name is required and must be at least 2 characters.',
      });
    }

    if (!email || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.',
      });
    }

    const passwordError = validatePasswordStrength(password);
    if (passwordError) {
      return res.status(400).json({
        success: false,
        message: passwordError,
      });
    }

    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Password and confirm password do not match.',
      });
    }

    if (!ALLOWED_ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Role must be either Admin or Inspector.',
      });
    }

    if (!ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Status must be either Active or Inactive.',
      });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'A user with this email address already exists.',
      });
    }

    const user = await User.create({
      fullName,
      email,
      password,
      phone,
      role,
      status,
    });

    return res.status(201).json({
      success: true,
      message: 'User created successfully.',
      data: user.toJSON(),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Get all users with search, filtering, pagination, and stats (Admin only)
 * @route   GET /api/users
 * @access  Private/Admin
 */
const getUsers = async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const role = typeof req.query.role === 'string' ? req.query.role.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
    const skip = (page - 1) * limit;

    const filter = {};

    if (search) {
      const safeSearch = escapeRegex(search);
      filter.$or = [
        { fullName: { $regex: safeSearch, $options: 'i' } },
        { email: { $regex: safeSearch, $options: 'i' } },
      ];
    }

    if (role && role !== 'All') {
      if (!ALLOWED_ROLES.includes(role)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid role filter. Allowed values: Admin, Inspector.',
        });
      }
      filter.role = role;
    }

    if (status && status !== 'All') {
      if (!ALLOWED_STATUSES.includes(status)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid status filter. Allowed values: Active, Inactive.',
        });
      }
      filter.status = status;
    }

    const [users, total, stats] = await Promise.all([
      User.find(filter)
        .select('-password')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      User.countDocuments(filter),
      getUserStats(),
    ]);

    return res.status(200).json({
      success: true,
      data: users,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
      stats: {
        totalUsers: stats.totalUsers,
        totalAdmins: stats.totalAdmins,
        totalInspectors: stats.totalInspectors,
        activeUsers: stats.activeUsers,
        inactiveUsers: stats.inactiveUsers,
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Get single user by ID (Admin only)
 * @route   GET /api/users/:id
 * @access  Private/Admin
 */
const getUserById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!ensureValidObjectId(id, res)) return;

    const user = await User.findById(id).select('-password');
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    return res.status(200).json({
      success: true,
      data: user,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Update user details without allowing password updates (Admin only)
 * @route   PUT /api/users/:id
 * @access  Private/Admin
 */
const updateUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!ensureValidObjectId(id, res)) return;

    if (req.body.password !== undefined) {
      return res.status(400).json({
        success: false,
        message: 'Password cannot be updated through this endpoint. Use PUT /api/users/:id/password instead.',
      });
    }

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    const isSelf = req.user._id.toString() === user._id.toString();

    if (req.body.fullName !== undefined) {
      const fullName = typeof req.body.fullName === 'string' ? req.body.fullName.trim() : '';
      if (!fullName || fullName.length < 2) {
        return res.status(400).json({
          success: false,
          message: 'Full name must be at least 2 characters.',
        });
      }
      user.fullName = fullName;
    }

    if (req.body.email !== undefined) {
      const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      if (!email || !EMAIL_REGEX.test(email)) {
        return res.status(400).json({
          success: false,
          message: 'Please provide a valid email address.',
        });
      }
      const existingEmail = await User.findOne({ email, _id: { $ne: user._id } });
      if (existingEmail) {
        return res.status(409).json({
          success: false,
          message: 'Another user with this email address already exists.',
        });
      }
      user.email = email;
    }

    if (req.body.phone !== undefined) {
      user.phone = typeof req.body.phone === 'string' ? req.body.phone.trim() : '';
    }

    if (req.body.role !== undefined) {
      if (!ALLOWED_ROLES.includes(req.body.role)) {
        return res.status(400).json({
          success: false,
          message: 'Role must be either Admin or Inspector.',
        });
      }
      if (isSelf && req.body.role !== 'Admin') {
        return res.status(400).json({
          success: false,
          message: 'You cannot remove your own Administrator role.',
        });
      }
      user.role = req.body.role;
    }

    if (req.body.status !== undefined) {
      if (!ALLOWED_STATUSES.includes(req.body.status)) {
        return res.status(400).json({
          success: false,
          message: 'Status must be either Active or Inactive.',
        });
      }
      if (isSelf && req.body.status !== 'Active') {
        return res.status(400).json({
          success: false,
          message: 'You cannot deactivate your own account.',
        });
      }
      user.status = req.body.status;
    }

    const updatedUser = await user.save();

    return res.status(200).json({
      success: true,
      message: 'User updated successfully.',
      data: updatedUser.toJSON(),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Delete user (Admin only, prevents self-deletion)
 * @route   DELETE /api/users/:id
 * @access  Private/Admin
 */
const deleteUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!ensureValidObjectId(id, res)) return;

    if (req.user._id.toString() === id) {
      return res.status(400).json({
        success: false,
        message: 'You cannot delete your own administrator account.',
      });
    }

    const user = await User.findByIdAndDelete(id).select('-password');
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'User deleted successfully.',
      data: { _id: user._id },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Change user password (requires current password verification)
 * @route   PUT /api/users/:id/password
 * @access  Private (Self or Admin)
 */
const updateUserPassword = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!ensureValidObjectId(id, res)) return;

    const isSelf = req.user._id.toString() === id;
    const isAdmin = req.user.role === 'Admin';

    if (!isSelf && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You can only change your own password.',
      });
    }

    const { currentPassword, newPassword, confirmPassword } = req.body;

    if (!currentPassword || typeof currentPassword !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Current password is required.',
      });
    }

    const passwordError = validatePasswordStrength(newPassword);
    if (passwordError) {
      return res.status(400).json({
        success: false,
        message: passwordError,
      });
    }

    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'New password and confirm password do not match.',
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        success: false,
        message: 'New password must be different from the current password.',
      });
    }

    const user = await User.findById(id).select('+password');
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    const isMatch = await user.matchPassword(currentPassword);
    if (!isMatch) {
      return res.status(400).json({
        success: false,
        message: 'Current password is incorrect.',
      });
    }

    user.password = newPassword;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Password updated successfully.',
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  createUser,
  getUsers,
  getUserById,
  updateUser,
  deleteUser,
  updateUserPassword,
};
