export async function synthesize(text: string, signal: AbortSignal) {
  const key = process.env.GEMINI_API_KEY?.trim();
  const unavailable = () => Response.json({ error: 'Gemini speech unavailable' }, { status: 503 });
  if (!key || !text || text.length > 1200) return unavailable();
  try {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST', redirect: 'error', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      body: JSON.stringify({
        model: 'gemini-3.8-flash-lite-tts', store: false,
        input: [{ type: 'user_input', content: [{
          type: 'text', text,
          annotations: [{ type: 'speech_metadata', style: 'Warm, conversational Indian Hindi. Pronounce English dish names naturally in an Indian accent.' }],
        }] }],
        response_format: { type: 'audio' },
        generation_config: { speech_config: [{ voice: 'Kore' }] },
      }),
    });
    if (!response.ok) return unavailable();
    const result: { steps: { content?: { type: string; data?: string; mime_type?: string }[] }[] } = await response.json();
    const clip = result.steps.flatMap(step => step.content ?? []).find(part => part.type === 'audio');
    if (!clip?.data || clip.mime_type !== 'audio/wav') return unavailable();
    return new Response(Buffer.from(clip.data, 'base64'), {
      headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, no-store' },
    });
  } catch { return unavailable(); }
}
