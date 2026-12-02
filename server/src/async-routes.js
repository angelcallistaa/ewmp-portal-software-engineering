// Express 4 only catches errors thrown synchronously by a route handler. Every handler is async now
// (database calls are awaited), so forward rejected promises to the error handler as well.
import Layer from 'express/lib/router/layer.js';

Layer.prototype.handle_request = function handleRequest(req, res, next) {
  const fn = this.handle;
  if (fn.length > 3) return next(); // error-handling middleware is invoked through handle_error
  try {
    const r = fn(req, res, next);
    if (r && typeof r.then === 'function') r.catch(next);
  } catch (err) {
    next(err);
  }
};
