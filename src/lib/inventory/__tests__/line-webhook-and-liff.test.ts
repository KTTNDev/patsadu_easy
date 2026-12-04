import {createHmac} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {
  INVENTORY_TOKEN_COOKIE,
  resolvePinAuthSecret,
  signInventoryUserToken,
  verifyInventorySessionToken,
} from '@/lib/auth/inventory-auth';
import {signInventoryPinToken} from '@/lib/auth/pin-auth';
import {
  triggerLineNotification,
  verifyLineWebhookSignature,
} from '@/lib/inventory/line-client';
import {upsertAuthorizedUser} from '@/lib/inventory/security-service';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';
import {createMobileRequisition, recordMobileStockIntake} from '@/lib/inventory/mobile-service';
import {
  processLineAuthAction,
  processLineWebhookPayload,
} from '@/lib/inventory/line-handlers';

const TEST_SECRET = 'test-line-channel-secret-2026';

function signBody(body: string, secret = TEST_SECRET): string {
  return createHmac('sha256', secret).update(body, 'utf8').digest('base64');
}

describe('Phase 23: LINE LIFF Auth, LineBindings, Webhook & Fail-Open Notifications', () => {
  let tmpDir: string;
  let origDbPath: string | undefined;
  let origLineToken: string | undefined;
  let origPin: string | undefined;
  let seededReqId = '';

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sarabun-line-p23-'));
    origDbPath = process.env.DATABASE_PATH;
    origLineToken = process.env.LINE_CHANNEL_ACCESS_TOKEN;
    origPin = process.env.INVENTORY_ACCESS_PIN;
    process.env.DATABASE_PATH = path.join(tmpDir, 'test.sqlite');
    delete process.env.LINE_CHANNEL_ACCESS_TOKEN;
    delete process.env.INVENTORY_ACCESS_PIN;

    const repo = getActiveInventoryRepository();
    await repo.update(state => {
      const withStaff = {
        ...state,
        staffDirectory: [
          {
            id: 'staff-admin-1',
            prefix: 'นาย',
            fullName: 'กิตตินันท์ พลรบ',
            nickname: 'กิต',
            position: 'เจ้าพนักงานธุรการปฏิบัติงาน',
            subUnit: 'กองสวัสดิการสังคม',
            usageCount: 1,
            isActive: true,
          },
        ],
      };
      const intake = recordMobileStockIntake(withStaff, {
        newMaterial: {
          name: 'กระดาษถ่ายเอกสาร A4',
          unit: 'รีม',
          categoryCode: '01',
          categoryType: 'วัสดุสำนักงาน',
          specification: '80 แกรม',
          storageLocation: 'ตู้พัสดุ 1',
          minStockQty: 5,
        },
        initialQty: 20,
        unitPrice: 120,
        sourceType: 'PURCHASE',
        referenceDocNo: 'PO-2569-01',
      });
      const req = createMobileRequisition(intake.state, {
        requesterName: 'นายกิตตินันท์ พลรบ',
        requesterPosition: 'เจ้าพนักงานธุรการปฏิบัติงาน',
        purpose: 'ใช้งานเอกสารราชการ',
        mode: 'RESERVE',
        lines: [{materialId: intake.materialId, requestedQty: 3}],
      });
      seededReqId = req.requisition.id;
      return req.state;
    });

    await upsertAuthorizedUser(
      {
        email: 'admin@chalong.go.th',
        fullName: 'นายกิตตินันท์ พลรบ',
        position: 'เจ้าพนักงานธุรการปฏิบัติงาน',
        role: 'ADMIN',
      },
      'test@chalong.go.th',
    );
  });

  afterAll(() => {
    if (origDbPath === undefined) delete process.env.DATABASE_PATH;
    else process.env.DATABASE_PATH = origDbPath;
    if (origLineToken === undefined) delete process.env.LINE_CHANNEL_ACCESS_TOKEN;
    else process.env.LINE_CHANNEL_ACCESS_TOKEN = origLineToken;
    if (origPin === undefined) delete process.env.INVENTORY_ACCESS_PIN;
    else process.env.INVENTORY_ACCESS_PIN = origPin;
  });

  it('verifies HMAC-SHA256 webhook signature strictly (401 on mismatch, 200 on valid)', async () => {
    const body = JSON.stringify({events: []});
    expect(verifyLineWebhookSignature(body, signBody(body), TEST_SECRET)).toBe(true);
    expect(verifyLineWebhookSignature(body, 'invalid-signature', TEST_SECRET)).toBe(false);

    const req = new Request('http://127.0.0.1:3000/api/line/webhook', {method: 'POST', body});
    const bad = await processLineWebhookPayload(body, 'bad-sig', req, {channelSecret: TEST_SECRET});
    expect(bad.status).toBe(401);

    const ok = await processLineWebhookPayload(body, signBody(body), req, {channelSecret: TEST_SECRET});
    expect(ok.status).toBe(200);
    expect(ok.body.ok).toBe(true);
  });

  it('handles EXCHANGE_TOKEN -> NEEDS_BINDING -> BIND_ACCOUNT -> AUTHENTICATED without breaking google/pin JWTs', async () => {
    const mockVerify = async () => ({
      lineUserId: 'U_TEST_ADMIN_001',
      displayName: 'Kittinan LINE',
      pictureUrl: 'https://example.com/avatar.jpg',
    });
    const req = new Request('http://127.0.0.1:3000/api/inventory/auth/line', {method: 'POST'});

    // 1. First visit -> NEEDS_BINDING
    const r1 = await processLineAuthAction(
      {action: 'EXCHANGE_TOKEN', idToken: 'mock-id-token'},
      req,
      {verifyIdToken: mockVerify},
    );
    expect(r1.status).toBe(200);
    const d1 = (await r1.json()) as {status: string; staffOptions: unknown[]};
    expect(d1.status).toBe('NEEDS_BINDING');
    expect(d1.staffOptions.length).toBeGreaterThan(0);

    // 2. Bind account -> AUTHENTICATED + sets INVENTORY_TOKEN_COOKIE
    const r2 = await processLineAuthAction(
      {
        action: 'BIND_ACCOUNT',
        idToken: 'mock-id-token',
        staffId: 'staff-admin-1',
        email: 'admin@chalong.go.th',
        notifyRequisition: true,
        notifyLowStock: true,
      },
      req,
      {verifyIdToken: mockVerify},
    );
    expect(r2.status).toBe(200);
    const d2 = (await r2.json()) as {status: string; user: {authMethod: string; role: string; lineUserId: string}};
    expect(d2.status).toBe('AUTHENTICATED');
    expect(d2.user.authMethod).toBe('line');
    expect(d2.user.role).toBe('ADMIN');
    expect(d2.user.lineUserId).toBe('U_TEST_ADMIN_001');
    const setCookie = r2.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(INVENTORY_TOKEN_COOKIE);

    // 3. Subsequent EXCHANGE_TOKEN -> AUTHENTICATED automatically
    const r3 = await processLineAuthAction(
      {action: 'EXCHANGE_TOKEN', idToken: 'mock-id-token'},
      req,
      {verifyIdToken: mockVerify},
    );
    const d3 = (await r3.json()) as {status: string};
    expect(d3.status).toBe('AUTHENTICATED');

    // 4. Existing 'google' and 'pin' JWT verification remain 100% unaffected
    const secret = resolvePinAuthSecret();
    const googleJwt = await signInventoryUserToken(
      {
        authMethod: 'google',
        email: 'admin@chalong.go.th',
        fullName: 'Google Admin',
        position: 'เจ้าหน้าที่',
        role: 'ADMIN',
      },
      secret,
    );
    const verifiedGoogle = await verifyInventorySessionToken(googleJwt, secret);
    expect(verifiedGoogle?.authMethod).toBe('google');
    expect(verifiedGoogle?.email).toBe('admin@chalong.go.th');

    const pinJwt = await signInventoryPinToken(secret);
    const verifiedPin = await verifyInventorySessionToken(pinJwt, secret);
    expect(verifiedPin?.authMethod).toBe('pin');
    expect(verifiedPin?.role).toBe('ADMIN');
  });

  it('replies with Arabic-numeral Flex Messages for Thai commands (เช็ก, รายงาน, ค้างเซ็น) and commits COMMIT_REQ postback for ADMIN', async () => {
    const req = new Request('http://127.0.0.1:3000/api/line/webhook', {method: 'POST'});

    // 1. Search command
    const searchBody = JSON.stringify({
      events: [
        {
          type: 'message',
          replyToken: 'rt-1',
          source: {userId: 'U_TEST_ADMIN_001'},
          message: {type: 'text', text: 'เช็ก กระดาษ'},
        },
      ],
    });
    const searchRes = await processLineWebhookPayload(
      searchBody,
      signBody(searchBody),
      req,
      {channelSecret: TEST_SECRET},
    );
    expect(searchRes.status).toBe(200);
    expect(searchRes.replies[0]?.[0]?.type).toBe('flex');
    const searchJson = JSON.stringify(searchRes.replies[0]?.[0]);
    expect(searchJson).toContain('กระดาษถ่ายเอกสาร A4');
    expect(searchJson).toContain('พร้อมเบิก 17 รีม'); // 20 - 3 reserved = 17 in Arabic digits
    expect(searchJson).toContain('tab=withdraw');

    // 2. Summary command
    const summaryBody = JSON.stringify({
      events: [
        {
          type: 'message',
          replyToken: 'rt-2',
          source: {userId: 'U_TEST_ADMIN_001'},
          message: {type: 'text', text: 'รายงาน'},
        },
      ],
    });
    const summaryRes = await processLineWebhookPayload(
      summaryBody,
      signBody(summaryBody),
      req,
      {channelSecret: TEST_SECRET},
    );
    expect(summaryRes.replies[0]?.[0]?.type).toBe('flex');
    expect(JSON.stringify(summaryRes.replies[0]?.[0])).toContain('tab=reports');

    // 3. Pending command
    const pendingBody = JSON.stringify({
      events: [
        {
          type: 'message',
          replyToken: 'rt-3',
          source: {userId: 'U_TEST_ADMIN_001'},
          message: {type: 'text', text: 'ค้างเซ็น'},
        },
      ],
    });
    const pendingRes = await processLineWebhookPayload(
      pendingBody,
      signBody(pendingBody),
      req,
      {channelSecret: TEST_SECRET},
    );
    expect(pendingRes.replies[0]?.[0]?.type).toBe('flex');
    expect(JSON.stringify(pendingRes.replies[0]?.[0])).toContain(`action=COMMIT_REQ&id=${seededReqId}`);

    // 4. Unauthorized postback rejected
    const unauthPostback = JSON.stringify({
      events: [
        {
          type: 'postback',
          replyToken: 'rt-4',
          source: {userId: 'U_UNBOUND_USER'},
          postback: {data: `action=COMMIT_REQ&id=${seededReqId}`},
        },
      ],
    });
    const unauthRes = await processLineWebhookPayload(
      unauthPostback,
      signBody(unauthPostback),
      req,
      {channelSecret: TEST_SECRET},
    );
    expect(JSON.stringify(unauthRes.replies[0]?.[0])).toContain('เฉพาะเจ้าหน้าที่พัสดุ (ADMIN)');

    // 5. Authorized ADMIN postback commits FIFO requisition atomically
    const adminPostback = JSON.stringify({
      events: [
        {
          type: 'postback',
          replyToken: 'rt-5',
          source: {userId: 'U_TEST_ADMIN_001'},
          postback: {data: `action=COMMIT_REQ&id=${seededReqId}`},
        },
      ],
    });
    const commitRes = await processLineWebhookPayload(
      adminPostback,
      signBody(adminPostback),
      req,
      {channelSecret: TEST_SECRET},
    );
    expect(JSON.stringify(commitRes.replies[0]?.[0])).toContain('ยืนยันตัดสต๊อกใบเบิก');
    const afterState = (await getActiveInventoryRepository().load()).data;
    const committed = afterState.requisitions.find(r => r.id === seededReqId);
    expect(committed?.status).toBe('COMMITTED');
    expect(afterState.lots[0]?.remainingQty).toBe(17);
  });

  it('executes fail-open when LINE_CHANNEL_ACCESS_TOKEN is unset', () => {
    delete process.env.LINE_CHANNEL_ACCESS_TOKEN;
    expect(() =>
      triggerLineNotification({
        bindings: [
          {
            lineUserId: 'U_TEST_ADMIN_001',
            email: 'admin@chalong.go.th',
            staffId: 'staff-admin-1',
            displayName: 'Test',
            pictureUrl: '',
            notifyRequisition: true,
            notifyLowStock: true,
            linkedAt: new Date().toISOString(),
            isActive: true,
          },
        ],
        kind: 'requisition',
        messages: [{type: 'text', text: 'test fail-open'}],
      }),
    ).not.toThrow();
  });
});
