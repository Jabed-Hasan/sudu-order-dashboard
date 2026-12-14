import cors from 'cors';
import express, { type Application } from 'express';
import helmet from 'helmet';
import globalErrorHandler from './app/middlewares/globalErrorHandler.js';
import notFound from './app/middlewares/notFound.js';
import router from './app/routes/index.js';
import config from './config/index.js';

const app: Application = express();

app.disable('x-powered-by');
app.set('trust proxy', 1); // Behind Vercel's proxy: lets the rate limiter see the client's real IP.

app.use(helmet());
if (config.corsOrigins.length) app.use(cors({ origin: config.corsOrigins }));
app.use(express.json({ limit: '10kb' }));

app.use('/api/v1', router);
app.use('/api', notFound);
app.use(globalErrorHandler);

export default app;
