/**
 * middleware/auth.js
 *
 * JWT-based auth guard. Login (routes/auth.js) issues a short-lived token
 * after PIN verification; every protected route runs requireAuth first.
 */

const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET; // set in nocommit/.env — never hardcode

/**
 * requireAuth(req, res, next)
 *   Params:  standard Express (req, res, next)
 *   Returns: void — calls next() on success, or responds 401
 *   Purpose: Reads the Bearer token from the Authorization header,
 *            verifies it, and attaches the decoded payload to
 *            req.user = { id, outletId, role }. Any route needing a
 *            logged-in user chains this first.
 */
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Missing auth token' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    // A linked phone's sync token (routes/sync.js) is not a user login.
    if (payload.device) throw new Error('device token');
    req.user = payload; // { id, outletId, role }
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/**
 * requireRole(...allowedRoles)
 *   Params:  allowedRoles (string[]) — e.g. requireRole('manager', 'admin')
 *   Returns: Express middleware function
 *   Purpose: Chains after requireAuth. Rejects with 403 if req.user.role
 *            isn't in the allowed list. Used to lock down admin/manager-only
 *            routes (e.g. viewing other outlets' data, creating outlets).
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };
}

module.exports = { requireAuth, requireRole };
