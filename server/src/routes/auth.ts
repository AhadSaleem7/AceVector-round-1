import { Router, type NextFunction, type Request, type Response } from 'express';
import { loginSchema, registerSchema } from '@acevector/shared';
import { requireAuth } from '../middleware/auth.js';
import { getUserById, loginUser, registerUser } from '../services/auth/authService.js';

export function createAuthRouter(): Router {
  const router = Router();

  router.post('/register', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = registerSchema.parse(req.body);
      const result = await registerUser(input);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = loginSchema.parse(req.body);
      const result = await loginUser(input);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await getUserById(req.auth!.userId);
      res.status(200).json({ user });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
