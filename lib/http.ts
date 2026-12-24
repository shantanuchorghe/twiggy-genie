export function allowedOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin || origin === new URL(request.url).origin) return true;
  const railway = process.env.RAILWAY_PUBLIC_DOMAIN;
  return origin === process.env.APP_ORIGIN || (!!railway && origin === 'https://' + railway);
}

// Per-process burst control for a single Node instance. Apply edge limits as well on shared hosts.
const counters = new Map<string, { count: number; expires: number }>();
export function throttled(request: Request, bucket: string, capacity: number) {
  const ip = process.env.TRUST_PROXY === '1'
    ? request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()
    : undefined;
  const key = bucket + ':' + (ip || 'shared');
  const now = Date.now();
  if (counters.size > 5000) {
    for (const [id, v] of counters) if (v.expires < now) counters.delete(id);
    if (counters.size > 5000 && !counters.has(key)) return true;
  }
  let record = counters.get(key);
  if (!record || record.expires <= now) {
    record = { count: 0, expires: now + 60000 };
    counters.set(key, record);
  }
  return ++record.count > capacity;
}
export function rejectBurst() {
  return Response.json({ error: 'Too many requests. Try again in a minute.' },
    { status: 429, headers: { 'Retry-After': '60' } });
}
