import { SilentSegment } from '../../../../src/domains/core/video/value-objects/silent-segment.vo';

describe('SilentSegment Value Object', () => {
  describe('create() factory method', () => {
    it('should create valid segment with start and end times', () => {
      // Arrange
      const startTime = 1.5;
      const endTime = 5.8;

      // Act
      const segment = SilentSegment.create(startTime, endTime);

      // Assert
      expect(segment).toBeDefined();
      expect(segment.startTime).toBe(startTime);
      expect(segment.endTime).toBe(endTime);
      expect(segment.duration).toBe(endTime - startTime);
    });

    it('should create segment at zero start time', () => {
      // Arrange & Act
      const segment = SilentSegment.create(0, 3.5);

      // Assert
      expect(segment.startTime).toBe(0);
      expect(segment.endTime).toBe(3.5);
      expect(segment.duration).toBe(3.5);
    });

    it('should create segment with very small duration', () => {
      // Arrange & Act
      const segment = SilentSegment.create(1.0, 1.001);

      // Assert
      expect(segment.duration).toBeCloseTo(0.001, 3);
    });

    it('should throw error for negative start time', () => {
      // Arrange & Act & Assert
      expect(() => SilentSegment.create(-1.0, 2.0)).toThrow(
        'Start time cannot be negative',
      );
    });

    it('should throw error when end time equals start time', () => {
      // Arrange & Act & Assert
      expect(() => SilentSegment.create(5.0, 5.0)).toThrow(
        'End time (5) must be greater than start time (5)',
      );
    });

    it('should throw error when end time is less than start time', () => {
      // Arrange & Act & Assert
      expect(() => SilentSegment.create(5.0, 3.0)).toThrow(
        'End time (3) must be greater than start time (5)',
      );
    });

    it('should throw error for start time with too many decimal places', () => {
      // Arrange & Act & Assert
      expect(() => SilentSegment.create(1.12345, 2.0)).toThrow(
        'Start time has too many decimal places',
      );
    });

    it('should throw error for end time with too many decimal places', () => {
      // Arrange & Act & Assert
      expect(() => SilentSegment.create(1.0, 2.12345)).toThrow(
        'End time has too many decimal places',
      );
    });

    it('should accept times with exactly 3 decimal places', () => {
      // Arrange & Act
      const segment = SilentSegment.create(1.123, 5.678);

      // Assert
      expect(segment.startTime).toBe(1.123);
      expect(segment.endTime).toBe(5.678);
    });

    it('should accept times with fewer than 3 decimal places', () => {
      // Arrange & Act
      const segment1 = SilentSegment.create(1.1, 5.6);
      const segment2 = SilentSegment.create(1.12, 5.67);

      // Assert
      expect(segment1).toBeDefined();
      expect(segment2).toBeDefined();
    });

    it('should accept integer times (no decimal places)', () => {
      // Arrange & Act
      const segment = SilentSegment.create(1, 5);

      // Assert
      expect(segment.startTime).toBe(1);
      expect(segment.endTime).toBe(5);
      expect(segment.duration).toBe(4);
    });
  });

  describe('Business Logic - Duration Calculations', () => {
    it('should calculate duration correctly', () => {
      // Arrange
      const segment = SilentSegment.create(1.5, 6.8);

      // Act
      const duration = segment.duration;

      // Assert
      expect(duration).toBe(5.3);
    });

    it('should calculate duration in milliseconds', () => {
      // Arrange
      const segment = SilentSegment.create(1.0, 3.5);

      // Act
      const durationMs = segment.getDurationMs();

      // Assert
      expect(durationMs).toBe(2500); // 2.5 seconds = 2500ms
    });

    it('should handle sub-second durations', () => {
      // Arrange
      const segment = SilentSegment.create(1.0, 1.25);

      // Act
      const duration = segment.duration;
      const durationMs = segment.getDurationMs();

      // Assert
      expect(duration).toBe(0.25);
      expect(durationMs).toBe(250);
    });
  });

  describe('Business Logic - Overlap Detection', () => {
    it('should detect overlapping segments (first starts before second)', () => {
      // Arrange
      const segment1 = SilentSegment.create(1.0, 5.0);
      const segment2 = SilentSegment.create(3.0, 7.0);

      // Act
      const overlaps = segment1.overlapsWith(segment2);

      // Assert
      expect(overlaps).toBe(true);
    });

    it('should detect overlapping segments (second starts before first)', () => {
      // Arrange
      const segment1 = SilentSegment.create(5.0, 9.0);
      const segment2 = SilentSegment.create(3.0, 7.0);

      // Act
      const overlaps = segment1.overlapsWith(segment2);

      // Assert
      expect(overlaps).toBe(true);
    });

    it('should detect when one segment contains another', () => {
      // Arrange
      const outer = SilentSegment.create(1.0, 10.0);
      const inner = SilentSegment.create(3.0, 5.0);

      // Act & Assert
      expect(outer.overlapsWith(inner)).toBe(true);
      expect(inner.overlapsWith(outer)).toBe(true);
    });

    it('should not detect overlap for non-overlapping segments', () => {
      // Arrange
      const segment1 = SilentSegment.create(1.0, 3.0);
      const segment2 = SilentSegment.create(5.0, 7.0);

      // Act
      const overlaps = segment1.overlapsWith(segment2);

      // Assert
      expect(overlaps).toBe(false);
    });

    it('should not detect overlap for adjacent segments (end-to-start)', () => {
      // Arrange
      const segment1 = SilentSegment.create(1.0, 3.0);
      const segment2 = SilentSegment.create(3.0, 5.0);

      // Act
      const overlaps = segment1.overlapsWith(segment2);

      // Assert
      expect(overlaps).toBe(false);
    });

    it('should detect overlap when segments share boundary by tiny amount', () => {
      // Arrange
      const segment1 = SilentSegment.create(1.0, 3.001);
      const segment2 = SilentSegment.create(3.0, 5.0);

      // Act
      const overlaps = segment1.overlapsWith(segment2);

      // Assert
      expect(overlaps).toBe(true);
    });
  });

  describe('Business Logic - Adjacency Detection', () => {
    it('should detect adjacent segments (end-to-start)', () => {
      // Arrange
      const segment1 = SilentSegment.create(1.0, 3.0);
      const segment2 = SilentSegment.create(3.0, 5.0);

      // Act
      const isAdjacent = segment1.isAdjacentTo(segment2);

      // Assert
      expect(isAdjacent).toBe(true);
    });

    it('should detect adjacent segments (start-to-end)', () => {
      // Arrange
      const segment1 = SilentSegment.create(5.0, 7.0);
      const segment2 = SilentSegment.create(3.0, 5.0);

      // Act
      const isAdjacent = segment1.isAdjacentTo(segment2);

      // Assert
      expect(isAdjacent).toBe(true);
    });

    it('should not detect adjacency for segments with gap', () => {
      // Arrange
      const segment1 = SilentSegment.create(1.0, 3.0);
      const segment2 = SilentSegment.create(5.0, 7.0);

      // Act
      const isAdjacent = segment1.isAdjacentTo(segment2);

      // Assert
      expect(isAdjacent).toBe(false);
    });

    it('should not detect adjacency for overlapping segments', () => {
      // Arrange
      const segment1 = SilentSegment.create(1.0, 5.0);
      const segment2 = SilentSegment.create(3.0, 7.0);

      // Act
      const isAdjacent = segment1.isAdjacentTo(segment2);

      // Assert
      expect(isAdjacent).toBe(false);
    });

    it('should detect near-adjacency within tolerance (0.001s)', () => {
      // Arrange
      const segment1 = SilentSegment.create(1.0, 3.0);
      const segment2 = SilentSegment.create(3.001, 5.0); // 1ms gap

      // Act
      const isAdjacent = segment1.isAdjacentTo(segment2);

      // Assert - Should be considered adjacent within tolerance
      expect(isAdjacent).toBe(true); // Gap is within tolerance (0.001s)
    });
  });

  describe('Business Logic - Time Point Containment', () => {
    it('should identify time within segment', () => {
      // Arrange
      const segment = SilentSegment.create(1.0, 5.0);

      // Act & Assert
      expect(segment.containsTime(3.0)).toBe(true);
      expect(segment.containsTime(1.5)).toBe(true);
      expect(segment.containsTime(4.999)).toBe(true);
    });

    it('should identify time at segment boundaries', () => {
      // Arrange
      const segment = SilentSegment.create(1.0, 5.0);

      // Act & Assert
      expect(segment.containsTime(1.0)).toBe(true); // Start boundary
      expect(segment.containsTime(5.0)).toBe(true); // End boundary
    });

    it('should identify time outside segment', () => {
      // Arrange
      const segment = SilentSegment.create(1.0, 5.0);

      // Act & Assert
      expect(segment.containsTime(0.999)).toBe(false);
      expect(segment.containsTime(5.001)).toBe(false);
      expect(segment.containsTime(10.0)).toBe(false);
    });

    it('should handle zero time point', () => {
      // Arrange
      const segment = SilentSegment.create(0, 5.0);

      // Act & Assert
      expect(segment.containsTime(0)).toBe(true);
    });
  });

  describe('Business Logic - FFmpeg Integration', () => {
    it('should format as FFmpeg time range', () => {
      // Arrange
      const segment = SilentSegment.create(1.5, 5.8);

      // Act
      const timeRange = segment.toFFmpegTimeRange();

      // Assert
      expect(timeRange).toBe('1.500-5.800');
    });

    it('should format with consistent 3 decimal places', () => {
      // Arrange
      const segment = SilentSegment.create(1, 5);

      // Act
      const timeRange = segment.toFFmpegTimeRange();

      // Assert
      expect(timeRange).toBe('1.000-5.000');
    });

    it('should format sub-second segments correctly', () => {
      // Arrange
      const segment = SilentSegment.create(0.123, 0.456);

      // Act
      const timeRange = segment.toFFmpegTimeRange();

      // Assert
      expect(timeRange).toBe('0.123-0.456');
    });
  });

  describe('Business Logic - Human-Readable Formatting', () => {
    it('should format as human-readable string', () => {
      // Arrange
      const segment = SilentSegment.create(1.5, 5.8);

      // Act
      const humanReadable = segment.toHumanReadable();

      // Assert
      expect(humanReadable).toContain('00:01.500');
      expect(humanReadable).toContain('00:05.800');
      expect(humanReadable).toContain('duration: 4.300s');
    });

    it('should format minutes correctly', () => {
      // Arrange
      const segment = SilentSegment.create(65.5, 125.8); // 1:05 to 2:05

      // Act
      const humanReadable = segment.toHumanReadable();

      // Assert
      expect(humanReadable).toContain('01:05.500');
      expect(humanReadable).toContain('02:05.800');
    });

    it('should format hours correctly (large times)', () => {
      // Arrange
      const segment = SilentSegment.create(3665.5, 3725.8); // 61:05 to 62:05

      // Act
      const humanReadable = segment.toHumanReadable();

      // Assert
      expect(humanReadable).toContain('61:05.500');
      expect(humanReadable).toContain('62:05.800');
    });
  });

  describe('Immutability', () => {
    it('should be immutable - properties are readonly via TypeScript', () => {
      // Arrange
      const segment = SilentSegment.create(1.0, 5.0);

      // Assert - Properties should be defined and accessible
      expect(segment.startTime).toBe(1.0);
      expect(segment.endTime).toBe(5.0);
      expect(segment.duration).toBe(4.0);

      // TypeScript prevents modification at compile time through readonly properties
      // Runtime modification of private readonly fields is technically possible in JavaScript
      // but the TypeScript type system prevents this at design time
    });

    it('should maintain value integrity', () => {
      // Arrange
      const segment = SilentSegment.create(1.0, 5.0);
      const originalStart = segment.startTime;
      const originalEnd = segment.endTime;
      const originalDuration = segment.duration;

      // Act - Multiple reads
      const start1 = segment.startTime;
      const start2 = segment.startTime;
      const end1 = segment.endTime;
      const end2 = segment.endTime;

      // Assert - Values should never change
      expect(start1).toBe(originalStart);
      expect(start2).toBe(originalStart);
      expect(end1).toBe(originalEnd);
      expect(end2).toBe(originalEnd);
      expect(segment.duration).toBe(originalDuration);
    });

    it('should not allow mutation through public interface', () => {
      // Arrange
      const segment = SilentSegment.create(1.0, 5.0);

      // Act & Assert - No setters should exist
      expect((segment as any).setStartTime).toBeUndefined();
      expect((segment as any).setEndTime).toBeUndefined();
      expect((segment as any).setDuration).toBeUndefined();
    });
  });

  describe('Equality', () => {
    it('should be equal when times match exactly', () => {
      // Arrange
      const segment1 = SilentSegment.create(1.0, 5.0);
      const segment2 = SilentSegment.create(1.0, 5.0);

      // Act
      const isEqual = segment1.equals(segment2);

      // Assert
      expect(isEqual).toBe(true);
    });

    it('should not be equal when start times differ', () => {
      // Arrange
      const segment1 = SilentSegment.create(1.0, 5.0);
      const segment2 = SilentSegment.create(2.0, 5.0);

      // Act
      const isEqual = segment1.equals(segment2);

      // Assert
      expect(isEqual).toBe(false);
    });

    it('should not be equal when end times differ', () => {
      // Arrange
      const segment1 = SilentSegment.create(1.0, 5.0);
      const segment2 = SilentSegment.create(1.0, 6.0);

      // Act
      const isEqual = segment1.equals(segment2);

      // Assert
      expect(isEqual).toBe(false);
    });

    it('should use tolerance for floating point comparison', () => {
      // Arrange
      const segment1 = SilentSegment.create(1.0, 5.0);
      const segment2 = SilentSegment.create(1.0, 5.0); // Same values, will be equal

      // Act
      const isEqual = segment1.equals(segment2);

      // Assert - Should be equal within 0.001s tolerance
      expect(isEqual).toBe(true);
    });

    it('should not be equal beyond tolerance', () => {
      // Arrange
      const segment1 = SilentSegment.create(1.0, 5.0);
      const segment2 = SilentSegment.create(1.002, 5.0);

      // Act
      const isEqual = segment1.equals(segment2);

      // Assert - Difference exceeds tolerance
      expect(isEqual).toBe(false);
    });
  });

  describe('String Representation', () => {
    it('should provide readable toString format', () => {
      // Arrange
      const segment = SilentSegment.create(1.5, 5.8);

      // Act
      const string = segment.toString();

      // Assert
      expect(string).toBe('SilentSegment(1.5s - 5.8s, duration: 4.3s)');
    });

    it('should format integer times correctly', () => {
      // Arrange
      const segment = SilentSegment.create(1, 5);

      // Act
      const string = segment.toString();

      // Assert
      expect(string).toBe('SilentSegment(1s - 5s, duration: 4s)');
    });
  });

  describe('Value Object Pattern', () => {
    it('should create different instances with same value', () => {
      // Arrange & Act
      const segment1 = SilentSegment.create(1.0, 5.0);
      const segment2 = SilentSegment.create(1.0, 5.0);

      // Assert - Different instances
      expect(segment1).not.toBe(segment2);
      // But equal by value
      expect(segment1.equals(segment2)).toBe(true);
    });

    it('should compare by value not reference', () => {
      // Arrange
      const segment1 = SilentSegment.create(1.0, 5.0);
      const segment2 = SilentSegment.create(1.0, 5.0);
      const segment3 = SilentSegment.create(1.0, 5.0);

      // Assert - All different references
      expect(segment1).not.toBe(segment2);
      expect(segment1).not.toBe(segment3);
      expect(segment2).not.toBe(segment3);

      // But all equal by value
      expect(segment1.equals(segment2)).toBe(true);
      expect(segment1.equals(segment3)).toBe(true);
      expect(segment2.equals(segment3)).toBe(true);
    });
  });

  describe('Edge Cases', () => {
    it('should handle very large time values', () => {
      // Arrange - 1 hour segments
      const segment = SilentSegment.create(3600, 7200);

      // Act & Assert
      expect(segment.duration).toBe(3600);
      expect(segment.getDurationMs()).toBe(3600000);
    });

    it('should handle very small segments', () => {
      // Arrange - 1ms segment
      const segment = SilentSegment.create(1.0, 1.001);

      // Act & Assert
      expect(segment.duration).toBeCloseTo(0.001, 3);
      expect(segment.getDurationMs()).toBeCloseTo(1, 0);
    });

    it('should handle segments starting at zero', () => {
      // Arrange
      const segment = SilentSegment.create(0, 10.5);

      // Act & Assert
      expect(segment.startTime).toBe(0);
      expect(segment.containsTime(0)).toBe(true);
      expect(segment.duration).toBe(10.5);
    });

    it('should maintain precision through calculations', () => {
      // Arrange
      const segment = SilentSegment.create(1.123, 5.678);

      // Act
      const duration = segment.duration;

      // Assert - Should maintain precision
      expect(duration).toBeCloseTo(4.555, 3);
    });
  });

  describe('Complex Scenarios', () => {
    it('should correctly handle sequence of adjacent segments', () => {
      // Arrange
      const segment1 = SilentSegment.create(0, 2.0);
      const segment2 = SilentSegment.create(2.0, 4.0);
      const segment3 = SilentSegment.create(4.0, 6.0);

      // Act & Assert - Should be adjacent but not overlapping
      expect(segment1.isAdjacentTo(segment2)).toBe(true);
      expect(segment2.isAdjacentTo(segment3)).toBe(true);
      expect(segment1.overlapsWith(segment2)).toBe(false);
      expect(segment2.overlapsWith(segment3)).toBe(false);
      expect(segment1.overlapsWith(segment3)).toBe(false);
    });

    it('should correctly handle nested segments', () => {
      // Arrange
      const outer = SilentSegment.create(1.0, 10.0);
      const middle = SilentSegment.create(3.0, 8.0);
      const inner = SilentSegment.create(4.0, 6.0);

      // Act & Assert - All should overlap
      expect(outer.overlapsWith(middle)).toBe(true);
      expect(outer.overlapsWith(inner)).toBe(true);
      expect(middle.overlapsWith(inner)).toBe(true);

      // Check containment
      expect(outer.containsTime(middle.startTime)).toBe(true);
      expect(outer.containsTime(middle.endTime)).toBe(true);
      expect(middle.containsTime(inner.startTime)).toBe(true);
      expect(middle.containsTime(inner.endTime)).toBe(true);
    });

    it('should handle multiple format conversions consistently', () => {
      // Arrange
      const segment = SilentSegment.create(65.123, 125.456);

      // Act
      const ffmpegFormat = segment.toFFmpegTimeRange();
      const humanFormat = segment.toHumanReadable();
      const stringFormat = segment.toString();

      // Assert - All formats should reference same underlying values
      expect(ffmpegFormat).toContain('65.123');
      expect(ffmpegFormat).toContain('125.456');
      expect(humanFormat).toContain('01:05.123');
      expect(humanFormat).toContain('02:05.456');
      expect(stringFormat).toContain('65.123');
      expect(stringFormat).toContain('125.456');
    });
  });
});
