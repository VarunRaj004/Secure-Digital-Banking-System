import { NextFunction, Request, RequestHandler, Response } from "express";

// Express 4 (unlike Express 5) does not catch a rejected promise from
// an async route handler — it just leaves the request hanging with no
// response. Wrapping every async handler in this routes the rejection
// to Express's error-handling middleware instead.
export function asyncHandler(fn: RequestHandler): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
