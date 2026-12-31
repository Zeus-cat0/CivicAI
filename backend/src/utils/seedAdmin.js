const dotenv = require('dotenv');
dotenv.config();

const mongoose = require('mongoose');
const connectDB = require('../config/database');
const User = require('../models/User');

const seedAdmin = async () => {
  try {
    await connectDB();

    const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@civicai.local').toLowerCase();
    const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin@1234';
    const adminName = process.env.SEED_ADMIN_NAME || 'CivicAI Administrator';

    const existing = await User.findOne({ email: adminEmail });
    if (existing) {
      console.log(`Admin account already exists: ${adminEmail} (role: ${existing.role})`);
      await mongoose.connection.close();
      return;
    }

    const admin = await User.create({
      fullName: adminName,
      email: adminEmail,
      password: adminPassword,
      role: 'Admin',
      status: 'Active',
      phone: '',
    });

    console.log(`Created Admin account successfully: ${admin.email}`);
    console.log('Remember to change the default password after first login.');
    await mongoose.connection.close();
  } catch (error) {
    console.error('Failed to seed admin account:', error.message);
    process.exit(1);
  }
};

seedAdmin();
