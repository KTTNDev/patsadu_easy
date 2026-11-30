import {describe, expect, it} from 'vitest';
import {
  getBootstrapAdminEmails,
  isGoogleInventoryAuthEnabled,
  isInventoryAuthRequired,
  signInventoryUserToken,
  verifyInventorySessionToken,
} from '../../auth/inventory-auth';
import {signInventoryPinToken} from '../../auth/pin-auth';
import {SHEET_HEADERS} from '../storage/sheets-client';

describe('Inventory Google OAuth & Security Session', () => {
  const secret = 'test-inventory-security-secret-32chars';

  it('signs and verifies a Google-authenticated user JWT with name, position, email, and role', async () => {
    const token = await signInventoryUserToken(
      {
        authMethod: 'google',
        email: 'Kittinan@Example.com',
        fullName: 'นายกิตตินันท์ พลรบ',
        position: 'เจ้าพนักงานธุรการปฏิบัติงาน',
        role: 'ADMIN',
        picture: 'https://example.com/p.jpg',
      },
      secret,
      '1h',
    );

    const user = await verifyInventorySessionToken(token, secret);
    expect(user).toEqual({
      authMethod: 'google',
      email: 'kittinan@example.com',
      fullName: 'นายกิตตินันท์ พลรบ',
      position: 'เจ้าพนักงานธุรการปฏิบัติงาน',
      role: 'ADMIN',
      picture: 'https://example.com/p.jpg',
    });
  });

  it('remains backward-compatible with legacy PIN JWT tokens', async () => {
    const pinToken = await signInventoryPinToken(secret, '1h');
    const user = await verifyInventorySessionToken(pinToken, secret);
    expect(user?.authMethod).toBe('pin');
    expect(user?.role).toBe('ADMIN');
  });

  it('enables Google auth automatically in INVENTORY_ONLY mode when OAuth env vars exist', () => {
    expect(
      isGoogleInventoryAuthEnabled({
        NEXT_PUBLIC_APP_MODE: 'INVENTORY_ONLY',
        GOOGLE_CLIENT_ID: 'cid',
        GOOGLE_CLIENT_SECRET: 'csec',
      }),
    ).toBe(true);

    expect(
      isGoogleInventoryAuthEnabled({
        NEXT_PUBLIC_APP_MODE: 'FULL',
        GOOGLE_CLIENT_ID: 'cid',
        GOOGLE_CLIENT_SECRET: 'csec',
      }),
    ).toBe(false);

    expect(
      isInventoryAuthRequired({
        NEXT_PUBLIC_APP_MODE: 'FULL',
        INVENTORY_GOOGLE_AUTH: '1',
        GOOGLE_CLIENT_ID: 'cid',
        GOOGLE_CLIENT_SECRET: 'csec',
      }),
    ).toBe(true);
  });

  it('parses INVENTORY_ADMIN_EMAILS bootstrap allowlist cleanly', () => {
    expect(
      getBootstrapAdminEmails({
        INVENTORY_ADMIN_EMAILS: ' Admin@Chalong.go.th, staff@gmail.com ; invalid ',
      }),
    ).toEqual(['admin@chalong.go.th', 'staff@gmail.com']);
  });

  it('defines AuthorizedUsers and AuditLog headers in Google Sheets schema', () => {
    expect(SHEET_HEADERS.AuthorizedUsers).toEqual([
      'email',
      'fullName',
      'position',
      'role',
      'isActive',
      'addedAt',
      'addedBy',
    ]);
    expect(SHEET_HEADERS.AuditLog).toEqual([
      'id',
      'timestamp',
      'actorEmail',
      'actorName',
      'actorPosition',
      'action',
      'entityType',
      'entityId',
      'summary',
      'detailJson',
    ]);
  });
});
