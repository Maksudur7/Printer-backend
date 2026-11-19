import { normalizeBdPhoneNumber, maskPhoneNumber } from '../src/v1/common/utils/phone.util';
import { generateServiceToken, generateGuaranteedUniqueToken } from '../src/v1/common/utils/token.util';
import { toStorageRelativePath, toStorageAbsolutePath } from '../src/v1/common/utils/path.util';

describe('Production Core Utilities & Services Verification', () => {
  describe('BD Phone Normalizer', () => {
    it('should normalize standard 11-digit phone', () => {
      expect(normalizeBdPhoneNumber('01712345678')).toBe('01712345678');
    });

    it('should normalize +880 international prefix', () => {
      expect(normalizeBdPhoneNumber('+8801812345678')).toBe('01812345678');
      expect(normalizeBdPhoneNumber('8801912345678')).toBe('01912345678');
    });

    it('should convert Bengali digits to standard English digits', () => {
      expect(normalizeBdPhoneNumber('০১৭১২৩৪৫৬৭৮')).toBe('01712345678');
      expect(normalizeBdPhoneNumber('+৮৮০১৮১২৩৪৫৬৭৮')).toBe('01812345678');
    });

    it('should mask phone numbers for public display', () => {
      expect(maskPhoneNumber('01712345678')).toBe('017****5678');
    });
  });

  describe('Crockford Base32 Token Generator', () => {
    it('should generate valid tokens for Photo Studio (PH)', () => {
      const token = generateServiceToken('PH');
      expect(token).toMatch(/^PH-\d{8}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/);
    });

    it('should generate valid tokens for Design Studio (DS)', () => {
      const token = generateServiceToken('DS');
      expect(token).toMatch(/^DS-\d{8}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/);
    });

    it('should generate valid tokens for Document Studio (DC)', () => {
      const token = generateServiceToken('DC');
      expect(token).toMatch(/^DC-\d{8}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/);
    });

    it('should handle collision check with retry mechanism', async () => {
      let attempts = 0;
      const uniqueToken = await generateGuaranteedUniqueToken('PH', async (candidate) => {
        attempts++;
        return attempts < 3; // First 2 collide, 3rd is unique
      });
      expect(attempts).toBe(3);
      expect(uniqueToken).toMatch(/^PH-\d{8}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/);
    });
  });

  describe('Storage Path Cross-Platform Normalizer', () => {
    it('should convert path to POSIX relative storage format', () => {
      const fullPath = process.cwd() + '/uploads/photos/originals/2026/11/19/test.jpg';
      const relPath = toStorageRelativePath(fullPath);
      expect(relPath).toContain('photos/originals/2026/11/19/test.jpg');
      expect(relPath).not.toContain('\\');
    });
  });
});
