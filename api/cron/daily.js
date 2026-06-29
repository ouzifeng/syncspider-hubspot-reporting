import { runReport } from '../../lib/report.js';
import { isAuthorized } from '../../lib/auth.js';

export default async function handler(req, res) {
  if (!isAuthorized(req)) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  try {
    const { report } = await runReport('daily');
    return res.status(200).json({
      ok: true,
      period: 'daily',
      reps: report.reps.length,
      totals: report.totals,
    });
  } catch (err) {
    console.error('daily report failed:', err);
    return res.status(500).json({ ok: false, error: String(err.message || err) });
  }
}
