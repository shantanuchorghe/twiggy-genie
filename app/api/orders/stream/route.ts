import { read, Unauthorized } from '../../../../lib/db.ts';
import { tools } from '../../../../lib/commerce.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const token = request.headers.get('cookie')?.match(/(?:^|;\s*)genie=([a-f0-9]+)/)?.[1] ?? '';
  const order_id = new URL(request.url).searchParams.get('id');
  async function track() {
    return tools.track_order.call(await read(token), { order_id });
  }
  let first: Awaited<ReturnType<typeof track>> | undefined;
  try { first = await track(); } catch (e) {
    return new Response(null, { status: e instanceof Unauthorized ? 401 : 404 });
  }
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const stop = () => { stopped = true; clearTimeout(timer); };
  const stream = new ReadableStream({
    start(controller) {
      let status = '';
      let ticks = 0;
      const finish = () => {
        if (stopped) return;
        stop();
        request.signal.removeEventListener('abort', finish);
        controller.close();
      };
      async function update() {
        if (stopped) return;
        try {
          const order = first ?? await track();
          first = undefined;
          if (stopped) return;
          if (status !== order.status) {
            controller.enqueue(encoder.encode('data: ' + JSON.stringify(order) + '\n\n'));
            status = order.status;
          } else if (ticks % 5 === 0) {
            controller.enqueue(encoder.encode(': heartbeat\n\n'));
          }
          if (status === 'CANCELLED' || status === 'DELIVERED' || ++ticks >= 70) return finish();
          timer = setTimeout(update, 2000);
        } catch { finish(); }
      }
      request.signal.addEventListener('abort', finish, { once: true });
      update();
    },
    cancel: stop,
  });
  return new Response(stream, { headers: {
    'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no',
  } });
}
