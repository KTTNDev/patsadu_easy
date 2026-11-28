import {describe, expect, it} from 'vitest';
import {
  isInventoryOnlyMode,
  isPinAuthEnabled,
  signInventoryPinToken,
  verifyInventoryPinToken,
  verifyPinConstantTime,
} from '../../auth/pin-auth';

describe('Phase 11 PIN Authentication (jose HS256)', () => {
  it('signs and verifies valid tokens, rejects tampered tokens or wrong secrets, and validates PINs in constant time', async () => {
    const secret = 'test-inventory-auth-secret-at-least-32-chars';

    // Constant-time PIN checks
    expect(verifyPinConstantTime('123456', '123456')).toBe(true);
    expect(verifyPinConstantTime('123457', '123456')).toBe(false);
    expect(verifyPinConstantTime('12345', '123456')).toBe(false);
    expect(verifyPinConstantTime('', '')).toBe(false);

    // JWT sign + verify
    const token = await signInventoryPinToken(secret, '30d');
    expect(token.split('.')).toHaveLength(3);
    expect(await verifyInventoryPinToken(token, secret)).toBe(true);

    // Wrong secret or tampered token MUST be rejected
    expect(await verifyInventoryPinToken(token, 'another-different-secret-32-characters')).toBe(false);
    expect(await verifyInventoryPinToken(`${token}tampered`, secret)).toBe(false);
    expect(await verifyInventoryPinToken('', secret)).toBe(false);
  });

  it('bypasses PIN auth when INVENTORY_ACCESS_PIN is unset and detects INVENTORY_ONLY mode', () => {
    expect(isPinAuthEnabled({})).toBe(false);
    expect(isPinAuthEnabled({INVENTORY_ACCESS_PIN: '  '})).toBe(false);
    expect(isPinAuthEnabled({INVENTORY_ACCESS_PIN: '2569'})).toBe(true);

    expect(isInventoryOnlyMode({})).toBe(false);
    expect(isInventoryOnlyMode({NEXT_PUBLIC_APP_MODE: 'FULL'})).toBe(false);
    expect(isInventoryOnlyMode({NEXT_PUBLIC_APP_MODE: 'INVENTORY_ONLY'})).toBe(true);
  });
});
