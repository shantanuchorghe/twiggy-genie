import { catalog } from '../../../lib/catalog.ts';
import { checkStorage } from '../../../lib/db.ts';

export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const { restaurants, dishes } = catalog();
    if (restaurants.length === 120 && dishes.length === 3000 && await checkStorage())
      return Response.json({ status: 'ready' });
  } catch {
    // Do not disclose database paths or environment variables.
  }
  return Response.json({ status: 'unavailable' }, { status: 503 });
}
