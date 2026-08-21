/**
 * middleware/errorHandler.js
 *
 * Express error-handling middleware (4-arg signature — must be mounted
 * LAST, after all routes). Route handlers that `throw` an unexpected
 * error (anything not already caught and turned into a 4xx response)
 * land here instead of crashing the process or leaking a stack trace to
 * the client.
 *
 * Function: errorHandler(err, req, res, next)
 *   Purpose: Logs the full error server-side, responds with a generic
 *            500 to the client. Kept deliberately minimal for v1 — swap
 *            console.error for a real logger (e.g. pino) if/when this
 *            goes to production across multiple outlets.
 */

function errorHandler(err, req, res, next) {
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.path}`, err);
  res.status(500).json({ error: 'Internal server error' });
}

module.exports = { errorHandler };
