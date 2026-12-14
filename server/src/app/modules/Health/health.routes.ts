import express from 'express';
import { HealthController } from './health.controller.js';

const router = express.Router();

router.get('/', HealthController.getHealth);

export const HealthRoutes = router;
