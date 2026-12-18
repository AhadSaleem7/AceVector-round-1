import { Router, type NextFunction, type Request, type Response } from 'express';
import { chatRequestSchema } from '@acevector/shared';
import { runAgentLoop } from '../services/agent/agentLoop.js';

export function createChatRouter(): Router {
  const router = Router();

  router.post('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = chatRequestSchema.parse(req.body);
      const response = await runAgentLoop(req.auth!, input);
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
