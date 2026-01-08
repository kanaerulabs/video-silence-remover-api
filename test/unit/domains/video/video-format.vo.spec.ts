import { VideoFormat } from '../../../../src/domains/core/video/value-objects/video-format.vo';

describe('VideoFormat Value Object', () => {
  describe('create() factory method', () => {
    it('should create MP4 format', () => {
      // Arrange & Act
      const format = VideoFormat.create('mp4');

      // Assert
      expect(format).toBeDefined();
      expect(format.value).toBe('mp4');
    });

    it('should create MOV format', () => {
      // Arrange & Act
      const format = VideoFormat.create('mov');

      // Assert
      expect(format).toBeDefined();
      expect(format.value).toBe('mov');
    });
  });

  describe('fromMimeType() factory method', () => {
    it('should create from video/mp4 MIME type', () => {
      // Arrange & Act
      const format = VideoFormat.fromMimeType('video/mp4');

      // Assert
      expect(format.value).toBe('mp4');
      expect(format.isMp4()).toBe(true);
    });

    it('should create from video/mpeg4 MIME type', () => {
      // Arrange & Act
      const format = VideoFormat.fromMimeType('video/mpeg4');

      // Assert
      expect(format.value).toBe('mp4');
    });

    it('should create from video/quicktime MIME type', () => {
      // Arrange & Act
      const format = VideoFormat.fromMimeType('video/quicktime');

      // Assert
      expect(format.value).toBe('mov');
      expect(format.isMov()).toBe(true);
    });

    it('should create from video/x-quicktime MIME type', () => {
      // Arrange & Act
      const format = VideoFormat.fromMimeType('video/x-quicktime');

      // Assert
      expect(format.value).toBe('mov');
    });

    it('should handle case-insensitive MIME types', () => {
      // Arrange & Act
      const format1 = VideoFormat.fromMimeType('VIDEO/MP4');
      const format2 = VideoFormat.fromMimeType('Video/QuickTime');

      // Assert
      expect(format1.value).toBe('mp4');
      expect(format2.value).toBe('mov');
    });

    it('should handle MIME types with leading/trailing whitespace', () => {
      // Arrange & Act
      const format = VideoFormat.fromMimeType('  video/mp4  ');

      // Assert
      expect(format.value).toBe('mp4');
    });

    it('should throw error for unsupported MIME type', () => {
      // Arrange & Act & Assert
      expect(() => VideoFormat.fromMimeType('video/avi')).toThrow(
        'Unsupported video MIME type: video/avi',
      );
    });

    it('should throw error for invalid MIME type', () => {
      // Arrange & Act & Assert
      expect(() => VideoFormat.fromMimeType('audio/mp3')).toThrow(
        'Unsupported video MIME type',
      );
    });

    it('should throw error for empty MIME type', () => {
      // Arrange & Act & Assert
      expect(() => VideoFormat.fromMimeType('')).toThrow(
        'Unsupported video MIME type',
      );
    });
  });

  describe('fromExtension() factory method', () => {
    it('should create from .mp4 extension with dot', () => {
      // Arrange & Act
      const format = VideoFormat.fromExtension('.mp4');

      // Assert
      expect(format.value).toBe('mp4');
    });

    it('should create from mp4 extension without dot', () => {
      // Arrange & Act
      const format = VideoFormat.fromExtension('mp4');

      // Assert
      expect(format.value).toBe('mp4');
    });

    it('should create from .mov extension with dot', () => {
      // Arrange & Act
      const format = VideoFormat.fromExtension('.mov');

      // Assert
      expect(format.value).toBe('mov');
    });

    it('should create from mov extension without dot', () => {
      // Arrange & Act
      const format = VideoFormat.fromExtension('mov');

      // Assert
      expect(format.value).toBe('mov');
    });

    it('should handle case-insensitive extensions', () => {
      // Arrange & Act
      const format1 = VideoFormat.fromExtension('.MP4');
      const format2 = VideoFormat.fromExtension('MOV');

      // Assert
      expect(format1.value).toBe('mp4');
      expect(format2.value).toBe('mov');
    });

    it('should throw error for unsupported extension', () => {
      // Arrange & Act & Assert
      expect(() => VideoFormat.fromExtension('.avi')).toThrow(
        'Unsupported video extension: .avi',
      );
    });

    it('should throw error for invalid extension', () => {
      // Arrange & Act & Assert
      expect(() => VideoFormat.fromExtension('.mp3')).toThrow(
        'Unsupported video extension',
      );
    });

    it('should throw error for empty extension', () => {
      // Arrange & Act & Assert
      expect(() => VideoFormat.fromExtension('')).toThrow(
        'Unsupported video extension',
      );
    });
  });

  describe('Business Logic - Format Checks', () => {
    it('should identify MP4 format correctly', () => {
      // Arrange
      const mp4Format = VideoFormat.create('mp4');
      const movFormat = VideoFormat.create('mov');

      // Act & Assert
      expect(mp4Format.isMp4()).toBe(true);
      expect(mp4Format.isMov()).toBe(false);
      expect(movFormat.isMp4()).toBe(false);
      expect(movFormat.isMov()).toBe(true);
    });
  });

  describe('Business Logic - Conversions', () => {
    it('should convert MP4 to MIME type', () => {
      // Arrange
      const format = VideoFormat.create('mp4');

      // Act
      const mimeType = format.toMimeType();

      // Assert
      expect(mimeType).toBe('video/mp4');
    });

    it('should convert MOV to MIME type', () => {
      // Arrange
      const format = VideoFormat.create('mov');

      // Act
      const mimeType = format.toMimeType();

      // Assert
      expect(mimeType).toBe('video/quicktime');
    });

    it('should convert to file extension without dot', () => {
      // Arrange
      const mp4Format = VideoFormat.create('mp4');
      const movFormat = VideoFormat.create('mov');

      // Act
      const mp4Ext = mp4Format.toExtension();
      const movExt = movFormat.toExtension();

      // Assert
      expect(mp4Ext).toBe('mp4');
      expect(movExt).toBe('mov');
    });
  });

  describe('Immutability', () => {
    it('should be immutable - value is readonly via TypeScript', () => {
      // Arrange
      const format = VideoFormat.create('mp4');

      // Assert - Value should be accessible
      expect(format.value).toBe('mp4');

      // TypeScript prevents modification at compile time through readonly property
      // Runtime modification of private readonly field is technically possible in JavaScript
      // but the TypeScript type system prevents this at design time
    });

    it('should maintain value integrity', () => {
      // Arrange
      const format = VideoFormat.create('mp4');
      const originalValue = format.value;

      // Act - Multiple reads should return same value
      const value1 = format.value;
      const value2 = format.value;

      // Assert
      expect(value1).toBe(originalValue);
      expect(value2).toBe(originalValue);
      expect(value1).toBe(value2);
    });
  });

  describe('Equality', () => {
    it('should be equal when values match', () => {
      // Arrange
      const format1 = VideoFormat.create('mp4');
      const format2 = VideoFormat.create('mp4');

      // Act
      const isEqual = format1.equals(format2);

      // Assert
      expect(isEqual).toBe(true);
    });

    it('should not be equal when values differ', () => {
      // Arrange
      const format1 = VideoFormat.create('mp4');
      const format2 = VideoFormat.create('mov');

      // Act
      const isEqual = format1.equals(format2);

      // Assert
      expect(isEqual).toBe(false);
    });

    it('should be equal when created from different factory methods', () => {
      // Arrange
      const format1 = VideoFormat.create('mp4');
      const format2 = VideoFormat.fromMimeType('video/mp4');
      const format3 = VideoFormat.fromExtension('.mp4');

      // Act & Assert
      expect(format1.equals(format2)).toBe(true);
      expect(format1.equals(format3)).toBe(true);
      expect(format2.equals(format3)).toBe(true);
    });
  });

  describe('String Representation', () => {
    it('should return uppercase format name', () => {
      // Arrange
      const mp4Format = VideoFormat.create('mp4');
      const movFormat = VideoFormat.create('mov');

      // Act
      const mp4String = mp4Format.toString();
      const movString = movFormat.toString();

      // Assert
      expect(mp4String).toBe('MP4');
      expect(movString).toBe('MOV');
    });
  });

  describe('Value Object Pattern', () => {
    it('should create different instances with same value', () => {
      // Arrange & Act
      const format1 = VideoFormat.create('mp4');
      const format2 = VideoFormat.create('mp4');

      // Assert - Different instances
      expect(format1).not.toBe(format2);
      // But equal by value
      expect(format1.equals(format2)).toBe(true);
    });

    it('should compare by value not reference', () => {
      // Arrange
      const format1 = VideoFormat.fromMimeType('video/mp4');
      const format2 = VideoFormat.fromExtension('.mp4');
      const format3 = VideoFormat.create('mp4');

      // Assert - All different references
      expect(format1).not.toBe(format2);
      expect(format1).not.toBe(format3);
      expect(format2).not.toBe(format3);

      // But all equal by value
      expect(format1.equals(format2)).toBe(true);
      expect(format1.equals(format3)).toBe(true);
      expect(format2.equals(format3)).toBe(true);
    });
  });

  describe('Edge Cases', () => {
    it('should handle multiple conversions correctly', () => {
      // Arrange
      const originalFormat = VideoFormat.create('mp4');

      // Act - Convert through different representations
      const mimeType = originalFormat.toMimeType();
      const fromMime = VideoFormat.fromMimeType(mimeType);
      const extension = fromMime.toExtension();
      const fromExt = VideoFormat.fromExtension(extension);

      // Assert - Should maintain same value through conversions
      expect(originalFormat.equals(fromMime)).toBe(true);
      expect(originalFormat.equals(fromExt)).toBe(true);
      expect(fromMime.equals(fromExt)).toBe(true);
    });

    it('should handle format identification consistently', () => {
      // Arrange
      const formats = [
        VideoFormat.create('mp4'),
        VideoFormat.fromMimeType('video/mp4'),
        VideoFormat.fromExtension('.mp4'),
      ];

      // Act & Assert - All should identify as MP4
      formats.forEach((format) => {
        expect(format.isMp4()).toBe(true);
        expect(format.isMov()).toBe(false);
        expect(format.value).toBe('mp4');
      });
    });
  });

  describe('Validation', () => {
    it('should only accept valid format values in create()', () => {
      // Arrange & Act & Assert
      expect(() => VideoFormat.create('mp4')).not.toThrow();
      expect(() => VideoFormat.create('mov')).not.toThrow();

      // TypeScript prevents invalid values at compile time
      // Invalid values like 'avi' cannot be passed due to type checking
      const mp4 = VideoFormat.create('mp4');
      const mov = VideoFormat.create('mov');
      expect(mp4.value).toBe('mp4');
      expect(mov.value).toBe('mov');
    });
  });

  describe('Factory Method Consistency', () => {
    it('should create equivalent objects from all factory methods', () => {
      // Arrange & Act
      const direct = VideoFormat.create('mp4');
      const fromMime = VideoFormat.fromMimeType('video/mp4');
      const fromExt = VideoFormat.fromExtension('mp4');

      // Assert - All methods should create equal objects
      expect(direct.value).toBe(fromMime.value);
      expect(direct.value).toBe(fromExt.value);
      expect(direct.isMp4()).toBe(fromMime.isMp4());
      expect(direct.toMimeType()).toBe(fromMime.toMimeType());
      expect(direct.toExtension()).toBe(fromExt.toExtension());
    });

    it('should handle MOV format consistently across factory methods', () => {
      // Arrange & Act
      const direct = VideoFormat.create('mov');
      const fromMime = VideoFormat.fromMimeType('video/quicktime');
      const fromExt = VideoFormat.fromExtension('.mov');

      // Assert
      expect(direct.equals(fromMime)).toBe(true);
      expect(direct.equals(fromExt)).toBe(true);
      expect(fromMime.equals(fromExt)).toBe(true);
      expect(direct.isMov()).toBe(true);
      expect(fromMime.isMov()).toBe(true);
      expect(fromExt.isMov()).toBe(true);
    });
  });
});
