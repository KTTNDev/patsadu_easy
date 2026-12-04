import {NextResponse} from 'next/server';
import {processLineWebhookPayload} from '@/lib/inventory/line-handlers';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-line-signature');
    const result = await processLineWebhookPayload(rawBody, signature, request);
    return NextResponse.json(result.body, {status: result.status, headers: PRIVATE_HEADERS});
  } catch (e) {
    return NextResponse.json(
      {error: e instanceof Error ? e.message : 'LINE webhook processing error'},
      {status: 500, headers: PRIVATE_HEADERS},
    );
  }
}
