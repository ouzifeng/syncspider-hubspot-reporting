// Vercel automatically adds `Authorization: Bearer <CRON_SECRET>` to cron
// invocations when CRON_SECRET is set in the project env. We verify it so the
// public endpoint cannot be triggered by anyone.

export function isAuthorized(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true; // no secret configured -> open (set one in production)
  const header = req.headers?.authorization || '';
  return header === `Bearer ${secret}`;
}
