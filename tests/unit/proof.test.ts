import { describe, expect, it } from 'vitest';
import { proof } from '../../src/net/proof';

describe('Schlüsselnachweis', () => {
  it('ist SHA-256 aus Schlüssel und Einmalwert, ein anderer Einmalwert gibt einen anderen Nachweis', async () => {
    expect(await proof('k-0123456789ab', 'n-ba9876543210')).toBe(
      '895df2f6f317802c013fc279d30272f69d8cd9e2031abbcfcb531a2dcf8fe165',
    );
    expect(await proof('k-0123456789ab', 'n-000000000000')).not.toBe(
      '895df2f6f317802c013fc279d30272f69d8cd9e2031abbcfcb531a2dcf8fe165',
    );
  });
});
