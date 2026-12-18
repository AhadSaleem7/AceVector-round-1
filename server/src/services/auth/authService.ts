import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import type { AuthResponse, LoginInput, RegisterInput, UserDto, UserRole } from '@acevector/shared';
import { BCRYPT_SALT_ROUNDS } from '../../config/constants.js';
import { getEnv } from '../../config/env.js';
import { User, type UserDocument } from '../../models/User.js';
import { AppError } from '../../utils/errors.js';

export interface JwtPayload {
  sub: string;
  role: UserRole;
}

export function toUserDto(user: UserDocument): UserDto {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}

export function signAuthToken(userId: string, role: UserRole): string {
  const env = getEnv();
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  };
  return jwt.sign({ sub: userId, role }, env.JWT_SECRET, options);
}

export function verifyAuthToken(token: string): JwtPayload {
  const env = getEnv();
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    if (
      typeof decoded !== 'object' ||
      decoded === null ||
      typeof decoded.sub !== 'string' ||
      (decoded.role !== 'admin' && decoded.role !== 'learner')
    ) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid authentication token');
    }
    return { sub: decoded.sub, role: decoded.role };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired authentication token');
  }
}

export async function registerUser(input: RegisterInput): Promise<AuthResponse> {
  const existing = await User.findOne({ email: input.email }).lean();
  if (existing) {
    throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
  }

  const passwordHash = await hashPassword(input.password);
  const created = await User.create({
    name: input.name,
    email: input.email,
    passwordHash,
    role: 'learner',
  });

  const user = toUserDto(created);
  const token = signAuthToken(user.id, user.role);
  return { token, user };
}

export async function loginUser(input: LoginInput): Promise<AuthResponse> {
  const userDoc = await User.findOne({ email: input.email });
  if (!userDoc) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const valid = await verifyPassword(input.password, userDoc.passwordHash);
  if (!valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const user = toUserDto(userDoc);
  const token = signAuthToken(user.id, user.role);
  return { token, user };
}

export async function getUserById(userId: string): Promise<UserDto> {
  const userDoc = await User.findById(userId);
  if (!userDoc) {
    throw new AppError(401, 'UNAUTHORIZED', 'User account not found');
  }
  return toUserDto(userDoc);
}
