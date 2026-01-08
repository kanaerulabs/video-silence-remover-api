import {
  IVideoTrimmingInputPort,
  VideoTrimmingInput,
  VideoTrimmingOutput,
  VideoNotFoundError,
  VideoNotReadyForTrimmingError,
  NoSilentSegmentsError,
  VideoTrimmingError,
} from '../../../../src/usecases/video-trimming/video-trimming.input-port';
import { VideoTrimmingUseCase } from '../../../../src/usecases/video-trimming/video-trimming.usecase';
import { IVideoRepository } from '../../../../src/domains/core/video/repositories/video.repository.interface';
import { IVideoProcessingService } from '../../../../src/usecases/interfaces/video-processing.service.interface';
import { IStorageService } from '../../../../src/usecases/interfaces/storage.service.interface';
import { Video } from '../../../../src/domains/core/video/entities/video.entity';
import { VideoStatus } from '../../../../src/domains/core/video/enums/video-status.enum';
import { VideoFormat } from '../../../../src/domains/core/video/value-objects/video-format.vo';
import { SilentSegment } from '../../../../src/domains/core/video/value-objects/silent-segment.vo';

/**
 * Unit Tests for VideoTrimmingUseCase
 *
 * Test Strategy:
 * - Use constructor-based dependency injection
 * - Mock all external dependencies (repositories, services)
 * - Test orchestration logic, NOT domain entity behavior
 * - Cover happy path, validation errors, edge cases, processing failures
 *
 * Test Categories:
 * 1. Happy Path - Successful trimming operations
 * 2. Validation Errors - Invalid inputs and states
 * 3. Processing Errors - FFmpeg and storage failures
 * 4. Edge Cases - Boundary conditions and special scenarios
 */
describe('VideoTrimmingUseCase', () => {
  let useCase: IVideoTrimmingInputPort;
  let mockVideoRepository: jest.Mocked<IVideoRepository>;
  let mockVideoProcessingService: jest.Mocked<IVideoProcessingService>;
  let mockStorageService: jest.Mocked<IStorageService>;

  // Test data
  const videoId = 'test-video-123';
  const storagePath = '/storage/videos/test-video-123.mp4';
  const processedPath = '/storage/processed/test-video-123-trimmed.mp4';

  beforeEach(() => {
    // Create fresh mocks for each test
    mockVideoRepository = {
      save: jest.fn(),
      findById: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findByStatus: jest.fn(),
      findByDateRange: jest.fn(),
      exists: jest.fn(),
      countByStatus: jest.fn(),
    } as jest.Mocked<IVideoRepository>;

    mockVideoProcessingService = {
      detectSilence: jest.fn(),
      removeSegments: jest.fn(),
      getMetadata: jest.fn(),
      extractAudio: jest.fn(),
      validateVideoFile: jest.fn(),
    } as jest.Mocked<IVideoProcessingService>;

    mockStorageService = {
      upload: jest.fn(),
      download: jest.fn(),
      delete: jest.fn(),
      getPath: jest.fn(),
      exists: jest.fn(),
      getFileSize: jest.fn(),
      copy: jest.fn(),
      move: jest.fn(),
      getFileStream: jest.fn(),
    } as jest.Mocked<IStorageService>;

    // Instantiate use case with mocks
    useCase = new VideoTrimmingUseCase(
      mockVideoRepository,
      mockVideoProcessingService,
      mockStorageService,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // ==================== HELPER FUNCTIONS ====================

  /**
   * Create a mock video in ANALYZING status with silent segments
   */
  function createAnalyzingVideoWithSegments(): Video {
    const video = Video.load(
      videoId,
      'test-video.mp4',
      VideoFormat.create('mp4'),
      10 * 1024 * 1024, // 10MB
      VideoStatus.ANALYZING,
      -40,
      new Date('2024-01-01T10:00:00Z'),
      undefined,
      undefined,
      storagePath,
      undefined,
      [
        SilentSegment.create(5.0, 8.5), // 3.5s silence
        SilentSegment.create(15.2, 18.7), // 3.5s silence
        SilentSegment.create(30.0, 35.0), // 5.0s silence
      ],
    );
    return video;
  }

  /**
   * Create a mock video in wrong status (e.g., UPLOADED)
   */
  function createVideoWithWrongStatus(status: VideoStatus): Video {
    return Video.load(
      videoId,
      'test-video.mp4',
      VideoFormat.create('mp4'),
      10 * 1024 * 1024,
      status,
      -40,
      new Date('2024-01-01T10:00:00Z'),
      undefined,
      undefined,
      storagePath,
    );
  }

  /**
   * Create a mock video in ANALYZING status but without segments
   */
  function createAnalyzingVideoWithoutSegments(): Video {
    return Video.load(
      videoId,
      'test-video.mp4',
      VideoFormat.create('mp4'),
      10 * 1024 * 1024,
      VideoStatus.ANALYZING,
      -40,
      new Date('2024-01-01T10:00:00Z'),
      undefined,
      undefined,
      storagePath,
      undefined,
      [], // No segments
    );
  }

  // ==================== HAPPY PATH TESTS ====================

  describe('Happy Path - Successful Trimming', () => {
    it('should successfully trim video with multiple silent segments', async () => {
      // Arrange
      const video = createAnalyzingVideoWithSegments();
      const input: VideoTrimmingInput = { videoId };

      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockStorageService.getFileSize.mockResolvedValue(8 * 1024 * 1024); // 8MB after compression
      mockVideoRepository.update.mockResolvedValue(video);

      // Act
      const result: VideoTrimmingOutput = await useCase.execute(input);

      // Assert
      expect(result).toBeDefined();
      expect(result.videoId).toBe(videoId);
      expect(result.status).toBe(VideoStatus.COMPLETED);
      expect(result.segmentsRemoved).toBe(3);
      expect(result.durationRemoved).toBeCloseTo(12.0, 1); // 3.5 + 3.5 + 5.0
      expect(result.processedPath).toBe(processedPath);
      expect(result.originalSizeBytes).toBe(10 * 1024 * 1024);
      expect(result.processedSizeBytes).toBe(8 * 1024 * 1024);
      expect(result.processingTimeMs).toBeGreaterThan(0);

      // Verify interactions
      expect(mockVideoRepository.findById).toHaveBeenCalledWith(videoId);
      expect(mockVideoProcessingService.removeSegments).toHaveBeenCalledWith(
        storagePath,
        video.silentSegments,
        expect.stringContaining('trimmed'),
      );
      expect(mockVideoRepository.update).toHaveBeenCalledWith(
        expect.objectContaining({
          id: videoId,
          status: VideoStatus.COMPLETED,
        }),
      );
    });

    it('should handle single silent segment correctly', async () => {
      // Arrange
      const video = Video.load(
        videoId,
        'test-video.mp4',
        VideoFormat.create('mp4'),
        10 * 1024 * 1024,
        VideoStatus.ANALYZING,
        -40,
        new Date(),
        undefined,
        undefined,
        storagePath,
        undefined,
        [SilentSegment.create(10.0, 12.5)], // Single 2.5s segment
      );

      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockStorageService.getFileSize.mockResolvedValue(9 * 1024 * 1024);
      mockVideoRepository.update.mockResolvedValue(video);

      // Act
      const result = await useCase.execute({ videoId });

      // Assert
      expect(result.segmentsRemoved).toBe(1);
      expect(result.durationRemoved).toBeCloseTo(2.5, 1);
      expect(result.status).toBe(VideoStatus.COMPLETED);
    });

    it('should calculate processing time accurately', async () => {
      // Arrange
      const video = createAnalyzingVideoWithSegments();
      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockImplementation(async () => {
        // Simulate processing delay
        await new Promise((resolve) => setTimeout(resolve, 100));
        return processedPath;
      });
      mockStorageService.getFileSize.mockResolvedValue(8 * 1024 * 1024);
      mockVideoRepository.update.mockResolvedValue(video);

      // Act
      const result = await useCase.execute({ videoId });

      // Assert
      expect(result.processingTimeMs).toBeGreaterThanOrEqual(100);
      expect(result.processingTimeMs).toBeLessThan(200); // Reasonable upper bound
    });

    it('should include video metadata in output when available', async () => {
      // Arrange
      const video = createAnalyzingVideoWithSegments();
      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockVideoProcessingService.getMetadata.mockResolvedValue({
        duration: 60.0,
        width: 1920,
        height: 1080,
        codec: 'h264',
        audioCodec: 'aac',
        frameRate: 30,
        bitrate: 5000000,
      });
      mockStorageService.getFileSize.mockResolvedValue(8 * 1024 * 1024);
      mockVideoRepository.update.mockResolvedValue(video);

      // Act
      const result = await useCase.execute({ videoId });

      // Assert
      expect(result.originalDuration).toBe(60.0);
      expect(result.finalDuration).toBeCloseTo(48.0, 1); // 60 - 12 seconds removed
    });
  });

  // ==================== VALIDATION ERROR TESTS ====================

  describe('Validation Errors', () => {
    it('should throw VideoNotFoundError when video does not exist', async () => {
      // Arrange
      mockVideoRepository.findById.mockResolvedValue(null);

      // Act & Assert
      await expect(useCase.execute({ videoId })).rejects.toThrow(
        VideoNotFoundError,
      );
      await expect(useCase.execute({ videoId })).rejects.toThrow(
        `Video not found: ${videoId}`,
      );

      expect(mockVideoRepository.findById).toHaveBeenCalledWith(videoId);
      expect(mockVideoProcessingService.removeSegments).not.toHaveBeenCalled();
    });

    it('should throw VideoNotReadyForTrimmingError when video status is UPLOADED', async () => {
      // Arrange
      const video = createVideoWithWrongStatus(VideoStatus.UPLOADED);
      mockVideoRepository.findById.mockResolvedValue(video);

      // Act & Assert
      await expect(useCase.execute({ videoId })).rejects.toThrow(
        VideoNotReadyForTrimmingError,
      );
      await expect(useCase.execute({ videoId })).rejects.toThrow(
        /not ready for trimming.*UPLOADED/,
      );

      expect(mockVideoProcessingService.removeSegments).not.toHaveBeenCalled();
    });

    it('should throw VideoNotReadyForTrimmingError when video status is COMPLETED', async () => {
      // Arrange
      const video = Video.load(
        videoId,
        'test-video.mp4',
        VideoFormat.create('mp4'),
        10 * 1024 * 1024,
        VideoStatus.COMPLETED,
        -40,
        new Date(),
        new Date(),
        undefined,
        storagePath,
        processedPath, // Required for COMPLETED status
      );
      mockVideoRepository.findById.mockResolvedValue(video);

      // Act & Assert
      await expect(useCase.execute({ videoId })).rejects.toThrow(
        VideoNotReadyForTrimmingError,
      );
      await expect(useCase.execute({ videoId })).rejects.toThrow(/COMPLETED/);
    });

    it('should throw VideoNotReadyForTrimmingError when video status is TRIMMING', async () => {
      // Arrange
      const video = createVideoWithWrongStatus(VideoStatus.TRIMMING);
      mockVideoRepository.findById.mockResolvedValue(video);

      // Act & Assert
      await expect(useCase.execute({ videoId })).rejects.toThrow(
        VideoNotReadyForTrimmingError,
      );
    });

    it('should throw VideoNotReadyForTrimmingError when video status is FAILED', async () => {
      // Arrange
      const video = Video.load(
        videoId,
        'test-video.mp4',
        VideoFormat.create('mp4'),
        10 * 1024 * 1024,
        VideoStatus.FAILED,
        -40,
        new Date(),
        new Date(),
        'Previous processing failed',
        storagePath,
      );
      mockVideoRepository.findById.mockResolvedValue(video);

      // Act & Assert
      await expect(useCase.execute({ videoId })).rejects.toThrow(
        VideoNotReadyForTrimmingError,
      );
    });

    it('should throw NoSilentSegmentsError when video has no segments detected', async () => {
      // Arrange
      const video = createAnalyzingVideoWithoutSegments();
      mockVideoRepository.findById.mockResolvedValue(video);

      // Act & Assert
      await expect(useCase.execute({ videoId })).rejects.toThrow(
        NoSilentSegmentsError,
      );
      await expect(useCase.execute({ videoId })).rejects.toThrow(
        /has no silent segments detected/,
      );

      expect(mockVideoProcessingService.removeSegments).not.toHaveBeenCalled();
    });

    it('should throw error for empty videoId', async () => {
      // Act & Assert
      await expect(useCase.execute({ videoId: '' })).rejects.toThrow();
    });

    it('should throw error for whitespace-only videoId', async () => {
      // Act & Assert
      await expect(useCase.execute({ videoId: '   ' })).rejects.toThrow();
    });

    it('should throw error for null videoId', async () => {
      // Act & Assert
      await expect(useCase.execute({ videoId: null as any })).rejects.toThrow();
    });

    it('should throw error for undefined videoId', async () => {
      // Act & Assert
      await expect(
        useCase.execute({ videoId: undefined as any }),
      ).rejects.toThrow();
    });
  });

  // ==================== PROCESSING ERROR TESTS ====================

  describe('Processing Errors', () => {
    it('should throw VideoTrimmingError when FFmpeg processing fails', async () => {
      // Arrange
      const video = createAnalyzingVideoWithSegments();
      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockRejectedValue(
        new Error('FFmpeg: Invalid codec parameters'),
      );

      // Act & Assert
      await expect(useCase.execute({ videoId })).rejects.toThrow(
        VideoTrimmingError,
      );
      await expect(useCase.execute({ videoId })).rejects.toThrow(
        /Failed to trim video/,
      );

      // Verify video was marked as failed
      expect(mockVideoRepository.update).toHaveBeenCalledWith(
        expect.objectContaining({
          status: VideoStatus.FAILED,
        }),
      );
    });

    it('should throw VideoTrimmingError when storage path is invalid', async () => {
      // Arrange
      const video = Video.load(
        videoId,
        'test-video.mp4',
        VideoFormat.create('mp4'),
        10 * 1024 * 1024,
        VideoStatus.ANALYZING,
        -40,
        new Date(),
        undefined,
        undefined,
        undefined, // No storage path!
        undefined,
        [SilentSegment.create(5.0, 8.5)],
      );
      mockVideoRepository.findById.mockResolvedValue(video);

      // Act & Assert
      await expect(useCase.execute({ videoId })).rejects.toThrow(
        VideoTrimmingError,
      );
      await expect(useCase.execute({ videoId })).rejects.toThrow(
        /storage path/i,
      );
    });

    it('should handle FFmpeg timeout gracefully', async () => {
      // Arrange
      const video = createAnalyzingVideoWithSegments();
      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockRejectedValue(
        new Error('FFmpeg process timed out after 300s'),
      );

      // Act & Assert
      await expect(useCase.execute({ videoId })).rejects.toThrow(
        VideoTrimmingError,
      );

      // Video should be marked as failed
      expect(mockVideoRepository.update).toHaveBeenCalledWith(
        expect.objectContaining({
          status: VideoStatus.FAILED,
        }),
      );
    });

    it('should handle out-of-memory errors during processing', async () => {
      // Arrange
      const video = createAnalyzingVideoWithSegments();
      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockRejectedValue(
        new Error('FFmpeg: Cannot allocate memory'),
      );

      // Act & Assert
      await expect(useCase.execute({ videoId })).rejects.toThrow(
        VideoTrimmingError,
      );
    });

    it('should handle storage service failures', async () => {
      // Arrange
      const video = createAnalyzingVideoWithSegments();
      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockStorageService.getFileSize.mockRejectedValue(
        new Error('Storage: File not found'),
      );

      // Act & Assert
      await expect(useCase.execute({ videoId })).rejects.toThrow();
    });

    it('should handle repository update failures', async () => {
      // Arrange
      const video = createAnalyzingVideoWithSegments();
      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockStorageService.getFileSize.mockResolvedValue(8 * 1024 * 1024);
      mockVideoRepository.update.mockRejectedValue(
        new Error('Database connection lost'),
      );

      // Act & Assert
      await expect(useCase.execute({ videoId })).rejects.toThrow();
    });
  });

  // ==================== EDGE CASES ====================

  describe('Edge Cases', () => {
    it('should handle video with very large number of segments (100+)', async () => {
      // Arrange
      const segments = Array.from({ length: 150 }, (_, i) =>
        SilentSegment.create(i * 2.0, i * 2.0 + 0.5),
      );
      const video = Video.load(
        videoId,
        'test-video.mp4',
        VideoFormat.create('mp4'),
        100 * 1024 * 1024,
        VideoStatus.ANALYZING,
        -40,
        new Date(),
        undefined,
        undefined,
        storagePath,
        undefined,
        segments,
      );

      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockStorageService.getFileSize.mockResolvedValue(50 * 1024 * 1024);
      mockVideoRepository.update.mockResolvedValue(video);

      // Act
      const result = await useCase.execute({ videoId });

      // Assert
      expect(result.segmentsRemoved).toBe(150);
      expect(result.durationRemoved).toBeCloseTo(75.0, 1); // 150 * 0.5s
    });

    it('should handle very short segments (< 1 second)', async () => {
      // Arrange
      const video = Video.load(
        videoId,
        'test-video.mp4',
        VideoFormat.create('mp4'),
        10 * 1024 * 1024,
        VideoStatus.ANALYZING,
        -40,
        new Date(),
        undefined,
        undefined,
        storagePath,
        undefined,
        [
          SilentSegment.create(5.0, 5.1), // 0.1s
          SilentSegment.create(10.5, 10.8), // 0.3s
        ],
      );

      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockStorageService.getFileSize.mockResolvedValue(9 * 1024 * 1024);
      mockVideoRepository.update.mockResolvedValue(video);

      // Act
      const result = await useCase.execute({ videoId });

      // Assert
      expect(result.segmentsRemoved).toBe(2);
      expect(result.durationRemoved).toBeCloseTo(0.4, 1);
    });

    it('should handle segments at video boundaries (start/end)', async () => {
      // Arrange
      const video = Video.load(
        videoId,
        'test-video.mp4',
        VideoFormat.create('mp4'),
        10 * 1024 * 1024,
        VideoStatus.ANALYZING,
        -40,
        new Date(),
        undefined,
        undefined,
        storagePath,
        undefined,
        [
          SilentSegment.create(0.0, 2.5), // At start
          SilentSegment.create(57.5, 60.0), // At end
        ],
      );

      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockStorageService.getFileSize.mockResolvedValue(8 * 1024 * 1024);
      mockVideoRepository.update.mockResolvedValue(video);

      // Act
      const result = await useCase.execute({ videoId });

      // Assert
      expect(result.segmentsRemoved).toBe(2);
      expect(result.status).toBe(VideoStatus.COMPLETED);
    });

    it('should handle very large video files (close to size limit)', async () => {
      // Arrange
      const video = Video.load(
        videoId,
        'test-video.mp4',
        VideoFormat.create('mp4'),
        499 * 1024 * 1024, // 499MB (just under 500MB limit)
        VideoStatus.ANALYZING,
        -40,
        new Date(),
        undefined,
        undefined,
        storagePath,
        undefined,
        [SilentSegment.create(30.0, 35.0)],
      );

      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockStorageService.getFileSize.mockResolvedValue(480 * 1024 * 1024);
      mockVideoRepository.update.mockResolvedValue(video);

      // Act
      const result = await useCase.execute({ videoId });

      // Assert
      expect(result.originalSizeBytes).toBe(499 * 1024 * 1024);
      expect(result.processedSizeBytes).toBe(480 * 1024 * 1024);
    });

    it('should handle consecutive adjacent segments', async () => {
      // Arrange
      const video = Video.load(
        videoId,
        'test-video.mp4',
        VideoFormat.create('mp4'),
        10 * 1024 * 1024,
        VideoStatus.ANALYZING,
        -40,
        new Date(),
        undefined,
        undefined,
        storagePath,
        undefined,
        [
          SilentSegment.create(5.0, 8.0),
          SilentSegment.create(8.0, 12.0), // Adjacent to previous
          SilentSegment.create(12.0, 15.5), // Adjacent to previous
        ],
      );

      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockStorageService.getFileSize.mockResolvedValue(8 * 1024 * 1024);
      mockVideoRepository.update.mockResolvedValue(video);

      // Act
      const result = await useCase.execute({ videoId });

      // Assert
      expect(result.segmentsRemoved).toBe(3);
      expect(result.durationRemoved).toBeCloseTo(10.5, 1); // Total: 3 + 4 + 3.5
    });

    it('should handle special characters in video filename', async () => {
      // Arrange
      const video = Video.load(
        videoId,
        'test-video-[special]-2024.mp4',
        VideoFormat.create('mp4'),
        10 * 1024 * 1024,
        VideoStatus.ANALYZING,
        -40,
        new Date(),
        undefined,
        undefined,
        storagePath,
        undefined,
        [SilentSegment.create(5.0, 8.0)],
      );

      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockStorageService.getFileSize.mockResolvedValue(9 * 1024 * 1024);
      mockVideoRepository.update.mockResolvedValue(video);

      // Act
      const result = await useCase.execute({ videoId });

      // Assert
      expect(result.status).toBe(VideoStatus.COMPLETED);
    });

    it('should handle MOV format videos', async () => {
      // Arrange
      const video = Video.load(
        videoId,
        'test-video.mov',
        VideoFormat.create('mov'),
        10 * 1024 * 1024,
        VideoStatus.ANALYZING,
        -40,
        new Date(),
        undefined,
        undefined,
        storagePath,
        undefined,
        [SilentSegment.create(5.0, 8.0)],
      );

      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockStorageService.getFileSize.mockResolvedValue(9 * 1024 * 1024);
      mockVideoRepository.update.mockResolvedValue(video);

      // Act
      const result = await useCase.execute({ videoId });

      // Assert
      expect(result.status).toBe(VideoStatus.COMPLETED);
    });

    it('should handle video ID with special characters', async () => {
      // Arrange
      const specialId = 'video-abc123-def456-xyz789';
      const video = Video.load(
        specialId,
        'test-video.mp4',
        VideoFormat.create('mp4'),
        10 * 1024 * 1024,
        VideoStatus.ANALYZING,
        -40,
        new Date(),
        undefined,
        undefined,
        storagePath,
        undefined,
        [SilentSegment.create(5.0, 8.0)],
      );

      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockStorageService.getFileSize.mockResolvedValue(9 * 1024 * 1024);
      mockVideoRepository.update.mockResolvedValue(video);

      // Act
      const result = await useCase.execute({ videoId: specialId });

      // Assert
      expect(result.videoId).toBe(specialId);
    });

    it('should handle precise segment timing (3 decimal places)', async () => {
      // Arrange
      const video = Video.load(
        videoId,
        'test-video.mp4',
        VideoFormat.create('mp4'),
        10 * 1024 * 1024,
        VideoStatus.ANALYZING,
        -40,
        new Date(),
        undefined,
        undefined,
        storagePath,
        undefined,
        [
          SilentSegment.create(5.123, 8.456),
          SilentSegment.create(15.789, 18.012),
        ],
      );

      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockStorageService.getFileSize.mockResolvedValue(9 * 1024 * 1024);
      mockVideoRepository.update.mockResolvedValue(video);

      // Act
      const result = await useCase.execute({ videoId });

      // Assert
      expect(result.durationRemoved).toBeCloseTo(5.556, 3); // Precise calculation
    });
  });

  // ==================== RESPONSE VALIDATION ====================

  describe('Response Validation', () => {
    it('should return all required fields in output', async () => {
      // Arrange
      const video = createAnalyzingVideoWithSegments();
      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockStorageService.getFileSize.mockResolvedValue(8 * 1024 * 1024);
      mockVideoRepository.update.mockResolvedValue(video);

      // Act
      const result = await useCase.execute({ videoId });

      // Assert - Verify all required fields exist
      expect(result).toHaveProperty('videoId');
      expect(result).toHaveProperty('status');
      expect(result).toHaveProperty('segmentsRemoved');
      expect(result).toHaveProperty('durationRemoved');
      expect(result).toHaveProperty('processedPath');
      expect(result).toHaveProperty('originalSizeBytes');
      expect(result).toHaveProperty('processingTimeMs');

      // Verify types
      expect(typeof result.videoId).toBe('string');
      expect(typeof result.status).toBe('string');
      expect(typeof result.segmentsRemoved).toBe('number');
      expect(typeof result.durationRemoved).toBe('number');
      expect(typeof result.processedPath).toBe('string');
      expect(typeof result.originalSizeBytes).toBe('number');
      expect(typeof result.processingTimeMs).toBe('number');
    });

    it('should return non-negative values for counts and durations', async () => {
      // Arrange
      const video = createAnalyzingVideoWithSegments();
      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockStorageService.getFileSize.mockResolvedValue(8 * 1024 * 1024);
      mockVideoRepository.update.mockResolvedValue(video);

      // Act
      const result = await useCase.execute({ videoId });

      // Assert
      expect(result.segmentsRemoved).toBeGreaterThanOrEqual(0);
      expect(result.durationRemoved).toBeGreaterThanOrEqual(0);
      expect(result.originalSizeBytes).toBeGreaterThan(0);
      expect(result.processingTimeMs).toBeGreaterThanOrEqual(0);
    });

    it('should return valid processed path format', async () => {
      // Arrange
      const video = createAnalyzingVideoWithSegments();
      mockVideoRepository.findById.mockResolvedValue(video);
      mockVideoProcessingService.removeSegments.mockResolvedValue(
        processedPath,
      );
      mockStorageService.getFileSize.mockResolvedValue(8 * 1024 * 1024);
      mockVideoRepository.update.mockResolvedValue(video);

      // Act
      const result = await useCase.execute({ videoId });

      // Assert
      expect(result.processedPath).toBeTruthy();
      expect(result.processedPath.length).toBeGreaterThan(0);
      expect(result.processedPath).toContain('/');
    });
  });
});
