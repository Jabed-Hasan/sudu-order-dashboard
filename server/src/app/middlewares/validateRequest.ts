import type { NextFunction, Request, Response } from 'express';
import type { z } from 'zod';

type SchemaOrFactory = z.ZodType | (() => z.ZodType);

/**
 * Validates and normalises `req.body` against a Zod schema before the controller
 * runs. Pass a factory when the schema depends on request-time values (e.g. today's date).
 * A failure throws a ZodError, which `globalErrorHandler` turns into a 400 with field details.
 */
const validateRequest =
  (schema: SchemaOrFactory) =>
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const resolved = typeof schema === 'function' ? schema() : schema;
    req.body = await resolved.parseAsync(req.body ?? {});
    next();
  };

export default validateRequest;
