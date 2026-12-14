import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { StatusCodes } from 'http-status-codes';
import config from '../../../config/index.js';
import auth from '../../middlewares/auth.js';
import validateRequest from '../../middlewares/validateRequest.js';
import { AuthController } from './auth.controller.js';
import { AuthValidation } from './auth.validation.js';

const router = express.Router();

/**
 * Slows down password guessing: N attempts per IP per 15 minutes. The in-memory
 * store is per instance; with several instances it moves to Redis (see README → Scalability).
 */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => config.auth.loginRateLimit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(StatusCodes.TOO_MANY_REQUESTS).json({
      success: false,
      message: 'Too many sign-in attempts. Try again in 15 minutes.',
      errorCode: 'TOO_MANY_REQUESTS',
    });
  },
});

router.post('/login', loginLimiter, validateRequest(AuthValidation.login), AuthController.login);
router.get('/me', auth(), AuthController.getMe);

export const AuthRoutes = router;
