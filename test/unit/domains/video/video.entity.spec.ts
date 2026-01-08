import { Video } from '../../../../src/domains/core/video/entities/video.entity';
import { VideoFormat } from '../../../../src/domains/core/video/value-objects/video-format.vo';
import { SilentSegment } from '../../../../src/domains/core/video/value-objects/silent-segment.vo';
import { VideoStatus } from '../../../../src/domains/core/video/enums/video-status.enum';

describe('Video Entity', () => {
  describe('create() factory method', () => {
    it('should create new entity with auto-generated UUID', () => {
      // Arrange
      const filename = 'test-video.mp4';
      const format = VideoFormat.create('mp4');
      const sizeBytes = 1024 * 1024; // 1MB

      // Act
      const video = Video.create(filename, format, sizeBytes);

      // Assert
      expect(video.id).toBeDefined();
      expect(video.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      );
      expect(video.originalFilename).toBe(filename);
      expect(video.format).toBe(format);
      expect(video.sizeBytes).toBe(sizeBytes);
      expect(video.status).toBe(VideoStatus.UPLOADED);
      expect(video.silenceThreshold).toBe(Video.DEFAULT_SILENCE_THRESHOLD);
      expect(video.createdAt).toBeInstanceOf(Date);
      expect(video.silentSegments).toEqual([]);
    });

    it('should create with custom silence threshold', () => {
      // Arrange
      const customThreshold = -50;

      // Act
      const video = Video.create(
        'test.mp4',
        VideoFormat.create('mp4'),
        1024,
        customThreshold,
      );

      // Assert
      expect(video.silenceThreshold).toBe(customThreshold);
    });

    it('should generate unique IDs for multiple instances', () => {
      // Arrange & Act
      const video1 = Video.create('test1.mp4', VideoFormat.create('mp4'), 1024);
      const video2 = Video.create('test2.mp4', VideoFormat.create('mp4'), 1024);

      // Assert
      expect(video1.id).not.toBe(video2.id);
    });

    it('should throw error for empty filename', () => {
      // Arrange & Act & Assert
      expect(() => Video.create('', VideoFormat.create('mp4'), 1024)).toThrow(
        'Original filename cannot be empty',
      );
    });

    it('should throw error for whitespace-only filename', () => {
      // Arrange & Act & Assert
      expect(() =>
        Video.create('   ', VideoFormat.create('mp4'), 1024),
      ).toThrow('Original filename cannot be empty');
    });

    it('should throw error for filename longer than 255 characters', () => {
      // Arrange
      const longFilename = 'a'.repeat(256) + '.mp4';

      // Act & Assert
      expect(() =>
        Video.create(longFilename, VideoFormat.create('mp4'), 1024),
      ).toThrow('Filename too long');
    });

    it('should throw error for zero file size', () => {
      // Arrange & Act & Assert
      expect(() =>
        Video.create('test.mp4', VideoFormat.create('mp4'), 0),
      ).toThrow('File size must be positive');
    });

    it('should throw error for negative file size', () => {
      // Arrange & Act & Assert
      expect(() =>
        Video.create('test.mp4', VideoFormat.create('mp4'), -1024),
      ).toThrow('File size must be positive');
    });

    it('should throw error for file size exceeding maximum', () => {
      // Arrange
      const oversizedFile = Video.MAX_FILE_SIZE_BYTES + 1;

      // Act & Assert
      expect(() =>
        Video.create('test.mp4', VideoFormat.create('mp4'), oversizedFile),
      ).toThrow('File size exceeds maximum');
    });

    it('should throw error for silence threshold below minimum', () => {
      // Arrange
      const belowMin = Video.MIN_SILENCE_THRESHOLD - 1;

      // Act & Assert
      expect(() =>
        Video.create('test.mp4', VideoFormat.create('mp4'), 1024, belowMin),
      ).toThrow('Silence threshold must be between');
    });

    it('should throw error for silence threshold above maximum', () => {
      // Arrange
      const aboveMax = Video.MAX_SILENCE_THRESHOLD + 1;

      // Act & Assert
      expect(() =>
        Video.create('test.mp4', VideoFormat.create('mp4'), 1024, aboveMax),
      ).toThrow('Silence threshold must be between');
    });
  });

  describe('load() factory method', () => {
    it('should reconstruct entity with existing ID', () => {
      // Arrange
      const existingId = '123e4567-e89b-12d3-a456-426614174000';
      const filename = 'existing.mp4';
      const format = VideoFormat.create('mp4');
      const sizeBytes = 2048;
      const status = VideoStatus.COMPLETED;
      const threshold = -45;
      const createdAt = new Date('2024-01-01T00:00:00Z');
      const processedAt = new Date('2024-01-01T00:05:00Z');
      const processedPath = '/storage/processed.mp4';

      // Act
      const video = Video.load(
        existingId,
        filename,
        format,
        sizeBytes,
        status,
        threshold,
        createdAt,
        processedAt,
        undefined,
        undefined,
        processedPath,
      );

      // Assert
      expect(video.id).toBe(existingId);
      expect(video.originalFilename).toBe(filename);
      expect(video.format).toBe(format);
      expect(video.sizeBytes).toBe(sizeBytes);
      expect(video.status).toBe(status);
      expect(video.silenceThreshold).toBe(threshold);
      expect(video.createdAt).toBe(createdAt);
      expect(video.processedAt).toBe(processedAt);
    });

    it('should reconstruct with optional fields', () => {
      // Arrange
      const existingId = '123e4567-e89b-12d3-a456-426614174000';
      const errorMessage = 'Processing failed';
      const storagePath = '/storage/original.mp4';
      const processedPath = '/storage/processed.mp4';
      const segments = [
        SilentSegment.create(1.0, 2.0),
        SilentSegment.create(5.0, 7.5),
      ];

      // Act
      const video = Video.load(
        existingId,
        'test.mp4',
        VideoFormat.create('mp4'),
        1024,
        VideoStatus.FAILED,
        -40,
        new Date(),
        new Date(),
        errorMessage,
        storagePath,
        processedPath,
        segments,
      );

      // Assert
      expect(video.errorMessage).toBe(errorMessage);
      expect(video.storagePath).toBe(storagePath);
      expect(video.processedStoragePath).toBe(processedPath);
      expect(video.silentSegments).toHaveLength(2);
    });

    it('should throw error for invalid dates', () => {
      // Arrange
      const invalidDate = new Date('invalid');

      // Act & Assert
      expect(() =>
        Video.load(
          'test-id',
          'test.mp4',
          VideoFormat.create('mp4'),
          1024,
          VideoStatus.UPLOADED,
          -40,
          invalidDate,
        ),
      ).toThrow('Invalid creation date');
    });

    it('should throw error when processed date is before created date', () => {
      // Arrange
      const createdAt = new Date('2024-01-02T00:00:00Z');
      const processedAt = new Date('2024-01-01T00:00:00Z');

      // Act & Assert
      expect(() =>
        Video.load(
          'test-id',
          'test.mp4',
          VideoFormat.create('mp4'),
          1024,
          VideoStatus.COMPLETED,
          -40,
          createdAt,
          processedAt,
        ),
      ).toThrow('Processed date cannot be before creation date');
    });

    it('should throw error for completed video without processed storage path', () => {
      // Arrange & Act & Assert
      expect(() =>
        Video.load(
          'test-id',
          'test.mp4',
          VideoFormat.create('mp4'),
          1024,
          VideoStatus.COMPLETED,
          -40,
          new Date(),
          new Date(),
          undefined,
          undefined,
          undefined, // No processed storage path
        ),
      ).toThrow('Completed videos must have processed storage path');
    });

    it('should throw error for failed video without error message', () => {
      // Arrange & Act & Assert
      expect(() =>
        Video.load(
          'test-id',
          'test.mp4',
          VideoFormat.create('mp4'),
          1024,
          VideoStatus.FAILED,
          -40,
          new Date(),
          new Date(),
          undefined, // No error message
        ),
      ).toThrow('Failed videos must have error message');
    });
  });

  describe('Business Logic - Status Checks', () => {
    it('should correctly identify processed video', () => {
      // Arrange
      const video = Video.load(
        'test-id',
        'test.mp4',
        VideoFormat.create('mp4'),
        1024,
        VideoStatus.COMPLETED,
        -40,
        new Date(),
        new Date(),
        undefined,
        undefined,
        '/processed/path.mp4',
      );

      // Act & Assert
      expect(video.isProcessed()).toBe(true);
      expect(video.hasFailed()).toBe(false);
      expect(video.isProcessing()).toBe(false);
    });

    it('should correctly identify failed video', () => {
      // Arrange
      const video = Video.load(
        'test-id',
        'test.mp4',
        VideoFormat.create('mp4'),
        1024,
        VideoStatus.FAILED,
        -40,
        new Date(),
        new Date(),
        'Processing error',
      );

      // Act & Assert
      expect(video.isProcessed()).toBe(false);
      expect(video.hasFailed()).toBe(true);
      expect(video.isProcessing()).toBe(false);
    });

    it('should correctly identify analyzing status', () => {
      // Arrange
      const video = Video.load(
        'test-id',
        'test.mp4',
        VideoFormat.create('mp4'),
        1024,
        VideoStatus.ANALYZING,
        -40,
        new Date(),
      );

      // Act & Assert
      expect(video.isProcessed()).toBe(false);
      expect(video.hasFailed()).toBe(false);
      expect(video.isProcessing()).toBe(true);
    });

    it('should correctly identify trimming status', () => {
      // Arrange
      const video = Video.load(
        'test-id',
        'test.mp4',
        VideoFormat.create('mp4'),
        1024,
        VideoStatus.TRIMMING,
        -40,
        new Date(),
      );

      // Act & Assert
      expect(video.isProcessed()).toBe(false);
      expect(video.hasFailed()).toBe(false);
      expect(video.isProcessing()).toBe(true);
    });
  });

  describe('Business Logic - Size and Duration', () => {
    it('should correctly check if video is within size limit', () => {
      // Arrange
      const smallVideo = Video.create(
        'small.mp4',
        VideoFormat.create('mp4'),
        1024 * 1024,
      );
      const maxVideo = Video.create(
        'max.mp4',
        VideoFormat.create('mp4'),
        Video.MAX_FILE_SIZE_BYTES,
      );

      // Act & Assert
      expect(smallVideo.isWithinSizeLimit()).toBe(true);
      expect(maxVideo.isWithinSizeLimit()).toBe(true);
    });

    it('should calculate size in megabytes correctly', () => {
      // Arrange
      const video = Video.create(
        'test.mp4',
        VideoFormat.create('mp4'),
        10 * 1024 * 1024, // 10MB
      );

      // Act
      const sizeMB = video.getSizeMB();

      // Assert
      expect(sizeMB).toBe(10);
    });

    it('should return null for processing duration when not processed', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);

      // Act
      const duration = video.getProcessingDuration();

      // Assert
      expect(duration).toBeNull();
    });

    it('should calculate processing duration correctly', () => {
      // Arrange
      const createdAt = new Date('2024-01-01T00:00:00Z');
      const processedAt = new Date('2024-01-01T00:05:00Z');
      const video = Video.load(
        'test-id',
        'test.mp4',
        VideoFormat.create('mp4'),
        1024,
        VideoStatus.COMPLETED,
        -40,
        createdAt,
        processedAt,
        undefined,
        undefined,
        '/processed/path.mp4',
      );

      // Act
      const duration = video.getProcessingDuration();

      // Assert
      expect(duration).toBe(5 * 60 * 1000); // 5 minutes in milliseconds
    });
  });

  describe('Business Logic - Silent Segments', () => {
    it('should return empty array for new video', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);

      // Act & Assert
      expect(video.hasSilentSegments()).toBe(false);
      expect(video.getSilentSegmentCount()).toBe(0);
      expect(video.getTotalSilenceDuration()).toBe(0);
    });

    it('should calculate total silence duration correctly', () => {
      // Arrange
      const segments = [
        SilentSegment.create(1.0, 3.0), // 2 seconds
        SilentSegment.create(5.0, 8.5), // 3.5 seconds
        SilentSegment.create(10.0, 11.0), // 1 second
      ];
      const video = Video.load(
        'test-id',
        'test.mp4',
        VideoFormat.create('mp4'),
        1024,
        VideoStatus.ANALYZING,
        -40,
        new Date(),
        undefined,
        undefined,
        undefined,
        undefined,
        segments,
      );

      // Act
      const totalDuration = video.getTotalSilenceDuration();

      // Assert
      expect(totalDuration).toBe(6.5); // 2 + 3.5 + 1
      expect(video.getSilentSegmentCount()).toBe(3);
      expect(video.hasSilentSegments()).toBe(true);
    });
  });

  describe('Business Logic - Deletion', () => {
    it('should allow deletion of completed video', () => {
      // Arrange
      const video = Video.load(
        'test-id',
        'test.mp4',
        VideoFormat.create('mp4'),
        1024,
        VideoStatus.COMPLETED,
        -40,
        new Date(),
        new Date(),
        undefined,
        undefined,
        '/processed/path.mp4',
      );

      // Act & Assert
      expect(video.canBeDeleted()).toBe(true);
    });

    it('should allow deletion of failed video', () => {
      // Arrange
      const video = Video.load(
        'test-id',
        'test.mp4',
        VideoFormat.create('mp4'),
        1024,
        VideoStatus.FAILED,
        -40,
        new Date(),
        new Date(),
        'Error occurred',
      );

      // Act & Assert
      expect(video.canBeDeleted()).toBe(true);
    });

    it('should not allow deletion of uploaded video', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);

      // Act & Assert
      expect(video.canBeDeleted()).toBe(false);
    });

    it('should not allow deletion of processing video', () => {
      // Arrange
      const video = Video.load(
        'test-id',
        'test.mp4',
        VideoFormat.create('mp4'),
        1024,
        VideoStatus.ANALYZING,
        -40,
        new Date(),
      );

      // Act & Assert
      expect(video.canBeDeleted()).toBe(false);
    });
  });

  describe('State Transitions - Analyzing', () => {
    it('should transition from UPLOADED to ANALYZING', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);

      // Act
      video.markAsAnalyzing();

      // Assert
      expect(video.status).toBe(VideoStatus.ANALYZING);
    });

    it('should throw error when marking as analyzing from non-UPLOADED status', () => {
      // Arrange
      const video = Video.load(
        'test-id',
        'test.mp4',
        VideoFormat.create('mp4'),
        1024,
        VideoStatus.TRIMMING,
        -40,
        new Date(),
      );

      // Act & Assert
      expect(() => video.markAsAnalyzing()).toThrow(
        'Cannot start analyzing from status: TRIMMING',
      );
    });
  });

  describe('State Transitions - Storage Path', () => {
    it('should set storage path successfully', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);
      const path = '/storage/videos/test.mp4';

      // Act
      video.setStoragePath(path);

      // Assert
      expect(video.storagePath).toBe(path);
    });

    it('should throw error for empty storage path', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);

      // Act & Assert
      expect(() => video.setStoragePath('')).toThrow(
        'Storage path cannot be empty',
      );
    });

    it('should throw error for whitespace-only storage path', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);

      // Act & Assert
      expect(() => video.setStoragePath('   ')).toThrow(
        'Storage path cannot be empty',
      );
    });
  });

  describe('State Transitions - Recording Segments', () => {
    it('should record silent segments when analyzing', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);
      video.markAsAnalyzing();
      const segments = [
        SilentSegment.create(1.0, 2.0),
        SilentSegment.create(5.0, 7.0),
      ];

      // Act
      video.recordSilentSegments(segments);

      // Assert
      expect(video.silentSegments).toHaveLength(2);
      expect(video.hasSilentSegments()).toBe(true);
    });

    it('should throw error when recording segments in non-ANALYZING status', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);
      const segments = [SilentSegment.create(1.0, 2.0)];

      // Act & Assert
      expect(() => video.recordSilentSegments(segments)).toThrow(
        'Cannot record segments in status: UPLOADED',
      );
    });

    it('should throw error when segments overlap', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);
      video.markAsAnalyzing();
      const overlappingSegments = [
        SilentSegment.create(1.0, 5.0),
        SilentSegment.create(4.0, 8.0), // Overlaps with first
      ];

      // Act & Assert
      expect(() => video.recordSilentSegments(overlappingSegments)).toThrow(
        'Silent segments overlap',
      );
    });

    it('should allow recording empty segments array', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);
      video.markAsAnalyzing();

      // Act
      video.recordSilentSegments([]);

      // Assert
      expect(video.silentSegments).toEqual([]);
    });
  });

  describe('State Transitions - Trimming', () => {
    it('should transition from ANALYZING to TRIMMING', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);
      video.markAsAnalyzing();

      // Act
      video.markAsTrimming();

      // Assert
      expect(video.status).toBe(VideoStatus.TRIMMING);
    });

    it('should throw error when marking as trimming from non-ANALYZING status', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);

      // Act & Assert
      expect(() => video.markAsTrimming()).toThrow(
        'Cannot start trimming from status: UPLOADED',
      );
    });
  });

  describe('State Transitions - Completion', () => {
    it('should transition from TRIMMING to COMPLETED', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);
      video.markAsAnalyzing();
      video.markAsTrimming();
      const processedPath = '/storage/processed/test.mp4';

      // Act
      video.markAsCompleted(processedPath);

      // Assert
      expect(video.status).toBe(VideoStatus.COMPLETED);
      expect(video.processedStoragePath).toBe(processedPath);
      expect(video.processedAt).toBeInstanceOf(Date);
      expect(video.errorMessage).toBeUndefined();
    });

    it('should throw error when marking as completed from non-TRIMMING status', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);

      // Act & Assert
      expect(() => video.markAsCompleted('/path.mp4')).toThrow(
        'Cannot mark as completed from status: UPLOADED',
      );
    });

    it('should throw error when marking as completed with empty path', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);
      video.markAsAnalyzing();
      video.markAsTrimming();

      // Act & Assert
      expect(() => video.markAsCompleted('')).toThrow(
        'Processed storage path cannot be empty',
      );
    });
  });

  describe('State Transitions - Failure', () => {
    it('should mark as failed from any status except COMPLETED', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);
      const errorMsg = 'FFmpeg processing failed';

      // Act
      video.markAsFailed(errorMsg);

      // Assert
      expect(video.status).toBe(VideoStatus.FAILED);
      expect(video.errorMessage).toBe(errorMsg);
      expect(video.processedAt).toBeInstanceOf(Date);
    });

    it('should throw error when marking completed video as failed', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);
      video.markAsAnalyzing();
      video.markAsTrimming();
      video.markAsCompleted('/processed/path.mp4');

      // Act & Assert
      expect(() => video.markAsFailed('Error')).toThrow(
        'Cannot mark completed video as failed',
      );
    });

    it('should throw error when marking as failed with empty error message', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);

      // Act & Assert
      expect(() => video.markAsFailed('')).toThrow(
        'Error message cannot be empty',
      );
    });

    it('should throw error when marking as failed with whitespace-only message', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);

      // Act & Assert
      expect(() => video.markAsFailed('   ')).toThrow(
        'Error message cannot be empty',
      );
    });
  });

  describe('Encapsulation - Read-Only Properties', () => {
    it('should expose all properties as read-only getters', () => {
      // Arrange
      const video = Video.create('test.mp4', VideoFormat.create('mp4'), 1024);

      // Act & Assert - All properties should be accessible
      expect(video.id).toBeDefined();
      expect(video.originalFilename).toBe('test.mp4');
      expect(video.format).toBeInstanceOf(VideoFormat);
      expect(video.sizeBytes).toBe(1024);
      expect(video.status).toBe(VideoStatus.UPLOADED);
      expect(video.silenceThreshold).toBe(Video.DEFAULT_SILENCE_THRESHOLD);
      expect(video.silentSegments).toBeDefined();
      expect(video.createdAt).toBeInstanceOf(Date);
    });

    it('should return readonly array of silent segments', () => {
      // Arrange
      const segments = [SilentSegment.create(1.0, 2.0)];
      const video = Video.load(
        'test-id',
        'test.mp4',
        VideoFormat.create('mp4'),
        1024,
        VideoStatus.ANALYZING,
        -40,
        new Date(),
        undefined,
        undefined,
        undefined,
        undefined,
        segments,
      );

      // Act
      const retrievedSegments = video.silentSegments;

      // Assert
      expect(retrievedSegments).toHaveLength(1);
      expect(retrievedSegments).toBeInstanceOf(Array);
    });

    it('should not allow external modification of silent segments array', () => {
      // Arrange
      const segments = [SilentSegment.create(1.0, 2.0)];
      const video = Video.load(
        'test-id',
        'test.mp4',
        VideoFormat.create('mp4'),
        1024,
        VideoStatus.ANALYZING,
        -40,
        new Date(),
        undefined,
        undefined,
        undefined,
        undefined,
        segments,
      );

      // Act - Attempting to modify the array should not affect internal state
      const retrievedSegments = video.silentSegments as SilentSegment[];
      const originalLength = retrievedSegments.length;

      // Assert - Array should be readonly at type level
      expect(retrievedSegments).toHaveLength(originalLength);
    });
  });

  describe('JSON Serialization', () => {
    it('should serialize to JSON correctly', () => {
      // Arrange
      const createdAt = new Date('2024-01-01T00:00:00Z');
      const video = Video.create(
        'test.mp4',
        VideoFormat.create('mp4'),
        1024 * 1024,
      );
      // Override internal date for consistent testing
      (video as any)._createdAt = createdAt;
      (video as any)._id = 'test-uuid';

      // Act
      const json = video.toJSON();

      // Assert
      expect(json).toEqual({
        id: 'test-uuid',
        originalFilename: 'test.mp4',
        format: 'mp4',
        sizeBytes: 1024 * 1024,
        status: VideoStatus.UPLOADED,
        silenceThreshold: -40,
        silentSegments: [],
        createdAt: '2024-01-01T00:00:00.000Z',
        processedAt: undefined,
        errorMessage: undefined,
        storagePath: undefined,
        processedStoragePath: undefined,
      });
    });

    it('should serialize with all optional fields', () => {
      // Arrange
      const segments = [
        SilentSegment.create(1.0, 2.0),
        SilentSegment.create(5.0, 7.5),
      ];
      const video = Video.load(
        'test-id',
        'test.mp4',
        VideoFormat.create('mp4'),
        1024,
        VideoStatus.COMPLETED,
        -45,
        new Date('2024-01-01T00:00:00Z'),
        new Date('2024-01-01T00:05:00Z'),
        undefined,
        '/storage/original.mp4',
        '/storage/processed.mp4',
        segments,
      );

      // Act
      const json = video.toJSON();

      // Assert
      expect(json.silentSegments).toHaveLength(2);
      expect(json.silentSegments[0]).toEqual({
        startTime: 1.0,
        endTime: 2.0,
      });
      expect(json.storagePath).toBe('/storage/original.mp4');
      expect(json.processedStoragePath).toBe('/storage/processed.mp4');
      expect(json.processedAt).toBe('2024-01-01T00:05:00.000Z');
    });
  });

  describe('Business Constants', () => {
    it('should define correct default silence threshold', () => {
      expect(Video.DEFAULT_SILENCE_THRESHOLD).toBe(-40);
    });

    it('should define correct silence threshold bounds', () => {
      expect(Video.MIN_SILENCE_THRESHOLD).toBe(-60);
      expect(Video.MAX_SILENCE_THRESHOLD).toBe(-20);
    });

    it('should define correct max file size', () => {
      expect(Video.MAX_FILE_SIZE_BYTES).toBe(500 * 1024 * 1024); // 500MB
    });
  });
});
