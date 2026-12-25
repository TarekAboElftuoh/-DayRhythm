import { describe, expect, it } from 'vitest';
import {
  SPIRC_ACTION,
  SPIRC_ENTITY,
  decodeSpircFrame,
  encodeSpircFrame,
  lamportWins,
} from './spircClient';

describe('spircClient binary Protobuf v3 codec', () => {
  // Golden bytes from the removed C++ encoder; Batch2.Tests.ps1 pins the Windows encoder to the same frames.
  it('writes the same bytes as the native encoders', () => {
    const frame = {
      version: 1, action: SPIRC_ACTION.UPSERT, entityKind: SPIRC_ENTITY.ALARM, entityId: 'alarm_trigger',
      clientId: 'win_native_test', opId: 'op1', lamportSeq: 1795560000000, timestampMs: 1795560000000,
      deleted: false, payload: new TextEncoder().encode('{"a":1}'),
    };
    expect(Array.from(encodeSpircFrame(frame), (b) => b.toString(16).padStart(2, '0')).join('')).toBe(
      '080110011805220d616c61726d5f747269676765722a0f77696e5f6e61746976655f7465737432036f7031' +
      '388094ddfda034408094ddfda03452077b2261223a317d',
    );
  });

  it('encodes and decodes a SpircFrame', () => {
    const payload = new TextEncoder().encode('{"cupsLogged":6}');
    const bytes = encodeSpircFrame({
      version: 1,
      action: SPIRC_ACTION.UPSERT,
      entityKind: SPIRC_ENTITY.STATE_V3,
      entityId: 'state_v3',
      clientId: 'win-pc-1',
      opId: 'op_abc',
      lamportSeq: 42,
      timestampMs: 1795560000000,
      deleted: false,
      payload,
    });

    const decoded = decodeSpircFrame(bytes);
    expect(decoded.version).toBe(1);
    expect(decoded.action).toBe(SPIRC_ACTION.UPSERT);
    expect(decoded.entityKind).toBe(SPIRC_ENTITY.STATE_V3);
    expect(decoded.entityId).toBe('state_v3');
    expect(decoded.clientId).toBe('win-pc-1');
    expect(decoded.opId).toBe('op_abc');
    expect(decoded.lamportSeq).toBe(42);
    expect(decoded.timestampMs).toBe(1795560000000);
    expect(decoded.deleted).toBe(false);
    expect(new TextDecoder().decode(decoded.payload)).toBe('{"cupsLogged":6}');
  });

  it('resolves Lamport ties deterministically by clientId', () => {
    expect(lamportWins(10, 'a', 11, 'a')).toBe(true);
    expect(lamportWins(10, 'b', 10, 'a')).toBe(false);
    expect(lamportWins(10, 'a', 10, 'b')).toBe(true);
  });

  it('encodes and decodes cross-device DISMISS_ALARM frame with and without payload', () => {
    const emptyDismiss = encodeSpircFrame({
      version: 1,
      action: SPIRC_ACTION.DISMISS_ALARM,
      entityKind: SPIRC_ENTITY.ALARM,
      entityId: 'alarm_dismiss',
      clientId: 'pc_client',
      opId: 'dism_1',
      lamportSeq: 99,
      timestampMs: 1795560000123,
      deleted: false,
      payload: new Uint8Array(0),
    });
    const decodedEmpty = decodeSpircFrame(emptyDismiss);
    expect(decodedEmpty.action).toBe(SPIRC_ACTION.DISMISS_ALARM);
    expect(decodedEmpty.entityKind).toBe(SPIRC_ENTITY.ALARM);
    expect(decodedEmpty.payload.length).toBe(0);

    const payload = new TextEncoder().encode(JSON.stringify({ action: 'water_confirmed', alertId: 'water' }));
    const fullDismiss = encodeSpircFrame({
      version: 1,
      action: SPIRC_ACTION.DISMISS_ALARM,
      entityKind: SPIRC_ENTITY.ALARM,
      entityId: 'alarm_dismiss',
      clientId: 'device_mobile_native',
      opId: 'mob_dism_1',
      lamportSeq: 100,
      timestampMs: 1795560000999,
      deleted: false,
      payload,
    });
    const decodedFull = decodeSpircFrame(fullDismiss);
    expect(decodedFull.action).toBe(SPIRC_ACTION.DISMISS_ALARM);
    expect(JSON.parse(new TextDecoder().decode(decodedFull.payload))).toEqual({
      action: 'water_confirmed',
      alertId: 'water',
    });
  });
});
