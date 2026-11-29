import { Request, Response } from "express";
import {
  claimIdempotencyKey,
  hashPayload,
  releaseIdempotencyKey,
  saveIdempotentResponse,
} from "../models/idempotency.repo";

interface RouteResult {
  status: number;
  body: unknown;
}

// Opt-in: a request with no Idempotency-Key header behaves exactly as
// before. A client that wants retry-safety on a money-moving endpoint
// sends the same key on every retry of the same logical action.
export async function withIdempotency(req: Request, res: Response, run: () => Promise<RouteResult>): Promise<void> {
  const key = req.header("Idempotency-Key");
  if (!key) {
    const { status, body } = await run();
    res.status(status).json(body);
    return;
  }

  // Includes the URL, not just the body — otherwise reusing one key
  // across e.g. /accounts/A/withdraw and /accounts/B/withdraw with the
  // identical body would look like the same request.
  const requestHash = hashPayload({ method: req.method, path: req.originalUrl, body: req.body });
  const claim = await claimIdempotencyKey(key, req.auth!.sub, requestHash);

  if (claim.kind === "conflict") {
    res.status(409).json({ error: "Idempotency key already used with a different request" });
    return;
  }
  if (claim.kind === "in_progress") {
    res.status(409).json({ error: "A request with this idempotency key is still being processed" });
    return;
  }
  if (claim.kind === "replay") {
    res.status(claim.response.status).json(claim.response.body);
    return;
  }

  try {
    const { status, body } = await run();
    await saveIdempotentResponse(key, req.auth!.sub, status, body);
    res.status(status).json(body);
  } catch (err) {
    await releaseIdempotencyKey(key, req.auth!.sub);
    throw err;
  }
}
