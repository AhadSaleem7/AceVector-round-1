import mongoose from 'mongoose';
import { getEnv } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { hashPassword } from '../src/services/auth/authService.js';
import { logger } from '../src/utils/logger.js';

async function seed(): Promise<void> {
  const env = getEnv();

  if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set in .env to run seed');
  }

  await mongoose.connect(env.MONGODB_URI, env.MONGODB_DB_NAME ? { dbName: env.MONGODB_DB_NAME } : undefined);

  try {
    const adminEmail = env.ADMIN_EMAIL.trim().toLowerCase();
    const existingAdmin = await User.findOne({ email: adminEmail });
    if (!existingAdmin) {
      await User.create({
        name: 'AceVector Admin',
        email: adminEmail,
        passwordHash: await hashPassword(env.ADMIN_PASSWORD),
        role: 'admin',
      });
      logger.info({ email: adminEmail }, 'Created admin user');
    } else {
      logger.info({ email: adminEmail }, 'Admin user already exists');
    }

    const learnerEmail = 'learner@acevector.demo';
    const existingLearner = await User.findOne({ email: learnerEmail });
    if (!existingLearner) {
      await User.create({
        name: 'Demo Learner',
        email: learnerEmail,
        passwordHash: await hashPassword('Learner@123'),
        role: 'learner',
      });
      logger.info({ email: learnerEmail }, 'Created demo learner user');
    } else {
      logger.info({ email: learnerEmail }, 'Demo learner already exists');
    }
  } finally {
    await mongoose.disconnect();
  }
}

seed().catch((err) => {
  logger.error({ err }, 'Seed failed');
  process.exit(1);
});
