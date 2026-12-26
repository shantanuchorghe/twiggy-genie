import { throttled, rejectBurst } from '../../../../lib/http.ts';
import { profileSchema } from '../../../../lib/catalog.ts';
import { register } from '../../../../lib/db.ts';

export async function POST(request: Request) {
  if (throttled(request, 'eval', 180)) return rejectBurst();
  const profile = profileSchema.safeParse(await request.json().catch(() => null));
  if (!profile.success)
    return Response.json({ error: 'Check your city, diet, allergens and budget.' }, { status: 400 });
  return Response.json({ token: await register(profile.data) }, { headers: { 'Cache-Control': 'no-store' } });
}
