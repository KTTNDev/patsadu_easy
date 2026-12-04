import {NextResponse} from 'next/server';
import {processLineAuthAction} from '@/lib/inventory/line-handlers';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    return await processLineAuthAction(body, request);
  } catch (e) {
    return NextResponse.json(
      {error: e instanceof Error ? e.message : 'เชื่อมต่อ LINE LIFF ไม่สำเร็จ'},
      {status: 500, headers: PRIVATE_HEADERS},
    );
  }
}
