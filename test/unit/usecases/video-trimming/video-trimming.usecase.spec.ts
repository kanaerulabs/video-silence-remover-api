import {
  IVideoTrimmingUseCase,
  VideoTrimmingInput,
  VideoTrimmingOutput,
  VideoNotFoundError,
  VideoNotReadyForTrimmingError,
  NoSilentSegmentsError,
  VideoFileNotAccessibleError,
  VideoTrimmingError,
} from '../../../../src/usecases/video-trimming/video-trimming.usecase.interface';
import { Video } from '../../../../src/domains/core/video/entities/video.entity';
import { VideoFormat } from '../../../../src/domains/core/video/value-objects/video-format.vo';
import { VideoStatus } from '../../../../src/domains/core/video/enums/video-status.enum';
import { SilentSegment } from '../../../../src/domains/core/video/value-objects/silent-segment.vo';
import { IVideoRepository } from '../../../../src/domains/core/video/repositories/video.repository.interface';
import { IVideoProcessingService } from '../../../../src/usecases/interfaces/video-processing.service.interface';
import { IStorageService } from '../../../../src/usecases/interfaces/storage.service.interface';
import {
  videoTrimmingUseCase,
  mockVideoRepository,
  mockVideoProcessingService,
  mockStorageService,
} from './video-trimming.runner';

/**
 * VideoTrimmingUseCaseTests
 *
 * Unit tests for video trimming use case following TDD principles.
 * Tests orchestration logic with mocked dependencies.
 *
 * Test Categories:
 * 1. Happy path - successful trimming
 * 2. Validation errors - video not found, wrong status, no segments
 * 3. File access errors - video file not accessible
 * 4. Processing errors - FFmpeg failures
 * 5. Edge cases - boundary conditions, special inputs
 */
export class VideoTrimmingUseCaseTests {
  constructor(private readonly useCase: IVideoTrimmingUseCase) {}

  /**
   * Test: Should successfully trim video with valid input
   */
  async testShouldTrimVideoSuccessfully(
    mockRepository: jest.Mocked<IVideoRepository>,
    mockProcessingService: jest.Mocked<IVideoProcessingService>,
    mockStorageService: jest.Mocked<IStorageService>,
  ): Promise<void> {
    // Arrange
    const videoId = '123e4567-e89b-12d3-a456-426614174000';
    const storagePath = '/uploads/video.mp4';
    const processedPath = '/processed/video-trimmed.mp4';

    const segments = [
      SilentSegment.create(10, 15),
      SilentSegment.create(30, 35),
      SilentSegment.create(50, 60),
    ];

    const video = Video.load(
      videoId,
      'test-video.mp4',
      VideoFormat.create('mp4'),
      1024 * 1024 * 10, // 10MB
      VideoStatus.ANALYZING,
      -40,
      new Date('2024-01-01'),
      undefined,
      undefined,
      storagePath,
      undefined,
      segments,
    );

    mockRepository.findById.mockResolvedValue(video);
    mockRepository.update.mockResolvedValue(video);
    mockProcessingService.removeSegments.mockResolvedValue(processedPath);

    const input: VideoTrimmingInput = { videoId };

    // Act
    const result = await this.useCase.execute(input);

    // Assert
    expect(result).toBeDefined();
    expect(result.videoId).toBe(videoId);
    expect(result.status).toBe(VideoStatus.COMPLETED);
    expect(result.segmentsRemoved).toBe(3);
    expect(result.durationRemoved).toBe(20); // 5 + 5 + 10 seconds
    expect(result.processedStoragePath).toBe(processedPath);
    expect(result.videoMetadata.filename).toBe('test-video.mp4');
    expect(result.videoMetadata.format).toBe('mp4');

    // Verify interactions
    expect(mockRepository.findById).toHaveBeenCalledWith(videoId);
    expect(mockProcessingService.removeSegments).toHaveBeenCalledWith(
      storagePath,
      segments,
      expect.stringContaining('trimmed'),
    );
    expect(mockRepository.update).toHaveBeenCalled();
  }

  /**
   * Test: Should throw VideoNotFoundError when video doesn't exist
   */
  async testShouldThrowVideoNotFoundError(
    mockRepository: jest.Mocked<IVideoRepository>,
  ): Promise<void> {
    // Arrange
    const videoId = 'non-existent-id';
    mockRepository.findById.mockResolvedValue(null);

    const input: VideoTrimmingInput = { videoId };

    // Act & Assert
    await expect(this.useCase.execute(input)).rejects.toThrow(
      VideoNotFoundError,
    );
    await expect(this.useCase.execute(input)).rejects.toThrow(
      `Video not found: ${videoId}`,
    );

    expect(mockRepository.findById).toHaveBeenCalledWith(videoId);
  }

  /**
   * Test: Should throw VideoNotReadyForTrimmingError when video status is not ANALYZING
   */
  async testShouldThrowVideoNotReadyForTrimmingError(
    mockRepository: jest.Mocked<IVideoRepository>,
  ): Promise<void> {
    // Arrange - video in UPLOADED status
    const videoId = '123e4567-e89b-12d3-a456-426614174000';
    const video = Video.load(
      videoId,
      'test-video.mp4',
      VideoFormat.create('mp4'),
      1024 * 1024 * 10,
      VideoStatus.UPLOADED, // Wrong status
      -40,
      new Date('2024-01-01'),
    );

    mockRepository.findById.mockResolvedValue(video);

    const input: VideoTrimmingInput = { videoId };

    // Act & Assert
    await expect(this.useCase.execute(input)).rejects.toThrow(
      VideoNotReadyForTrimmingError,
    );
    await expect(this.useCase.execute(input)).rejects.toThrow(
      'is not ready for trimming',
    );
  }

  /**
   * Test: Should throw VideoNotReadyForTrimmingError when video status is COMPLETED
   */
  async testShouldThrowErrorWhenVideoAlreadyCompleted(
    mockRepository: jest.Mocked<IVideoRepository>,
  ): Promise<void> {
    // Arrange - video already completed
    const videoId = '123e4567-e89b-12d3-a456-426614174000';
    const createdAt = new Date('2024-01-01T00:00:00Z');
    const processedAt = new Date('2024-01-01T01:00:00Z');
    const video = Video.load(
      videoId,
      'test-video.mp4',
      VideoFormat.create('mp4'),
      1024 * 1024 * 10,
      VideoStatus.COMPLETED, // Already completed
      -40,
      createdAt,
      processedAt,
      undefined,
      '/uploads/video.mp4',
      '/processed/video-trimmed.mp4',
    );

    mockRepository.findById.mockResolvedValue(video);

    const input: VideoTrimmingInput = { videoId };

    // Act & Assert
    await expect(this.useCase.execute(input)).rejects.toThrow(
      VideoNotReadyForTrimmingError,
    );
  }

  /**
   * Test: Should throw NoSilentSegmentsError when video has no silent segments
   */
  async testShouldThrowNoSilentSegmentsError(
    mockRepository: jest.Mocked<IVideoRepository>,
  ): Promise<void> {
    // Arrange - video with no silent segments
    const videoId = '123e4567-e89b-12d3-a456-426614174000';
    const video = Video.load(
      videoId,
      'test-video.mp4',
      VideoFormat.create('mp4'),
      1024 * 1024 * 10,
      VideoStatus.ANALYZING,
      -40,
      new Date('2024-01-01'),
      undefined,
      undefined,
      '/uploads/video.mp4',
      undefined,
      [], // No segments
    );

    mockRepository.findById.mockResolvedValue(video);

    const input: VideoTrimmingInput = { videoId };

    // Act & Assert
    await expect(this.useCase.execute(input)).rejects.toThrow(
      NoSilentSegmentsError,
    );
    await expect(this.useCase.execute(input)).rejects.toThrow(
      'has no silent segments to remove',
    );
  }

  /**
   * Test: Should throw VideoFileNotAccessibleError when storage path is not set
   */
  async testShouldThrowVideoFileNotAccessibleErrorWhenPathMissing(
    mockRepository: jest.Mocked<IVideoRepository>,
  ): Promise<void> {
    // Arrange - video without storage path
    const videoId = '123e4567-e89b-12d3-a456-426614174000';
    const segments = [SilentSegment.create(10, 15)];

    const video = Video.load(
      videoId,
      'test-video.mp4',
      VideoFormat.create('mp4'),
      1024 * 1024 * 10,
      VideoStatus.ANALYZING,
      -40,
      new Date('2024-01-01'),
      undefined,
      undefined,
      undefined, // No storage path
      undefined,
      segments,
    );

    mockRepository.findById.mockResolvedValue(video);

    const input: VideoTrimmingInput = { videoId };

    // Act & Assert
    await expect(this.useCase.execute(input)).rejects.toThrow(
      VideoFileNotAccessibleError,
    );
  }

  /**
   * Test: Should throw VideoTrimmingError when FFmpeg processing fails
   */
  async testShouldThrowVideoTrimmingErrorOnFFmpegFailure(
    mockRepository: jest.Mocked<IVideoRepository>,
    mockProcessingService: jest.Mocked<IVideoProcessingService>,
    mockStorageService: jest.Mocked<IStorageService>,
  ): Promise<void> {
    // Arrange
    const videoId = '123e4567-e89b-12d3-a456-426614174000';
    const storagePath = '/uploads/video.mp4';
    const segments = [SilentSegment.create(10, 15)];

    const video = Video.load(
      videoId,
      'test-video.mp4',
      VideoFormat.create('mp4'),
      1024 * 1024 * 10,
      VideoStatus.ANALYZING,
      -40,
      new Date('2024-01-01'),
      undefined,
      undefined,
      storagePath,
      undefined,
      segments,
    );

    mockRepository.findById.mockResolvedValue(video);
    mockProcessingService.removeSegments.mockRejectedValue(
      new Error('FFmpeg command failed: Invalid codec'),
    );

    const input: VideoTrimmingInput = { videoId };

    // Act & Assert
    await expect(this.useCase.execute(input)).rejects.toThrow(
      VideoTrimmingError,
    );

    // Verify video status updated to FAILED
    expect(mockRepository.update).toHaveBeenCalled();
  }

  /**
   * Test: Should handle single silent segment
   */
  async testShouldHandleSingleSilentSegment(
    mockRepository: jest.Mocked<IVideoRepository>,
    mockProcessingService: jest.Mocked<IVideoProcessingService>,
    mockStorageService: jest.Mocked<IStorageService>,
  ): Promise<void> {
    // Arrange
    const videoId = '123e4567-e89b-12d3-a456-426614174000';
    const storagePath = '/uploads/video.mp4';
    const processedPath = '/processed/video-trimmed.mp4';
    const segments = [SilentSegment.create(10, 15)]; // Single 5-second segment

    const video = Video.load(
      videoId,
      'test-video.mp4',
      VideoFormat.create('mp4'),
      1024 * 1024 * 10,
      VideoStatus.ANALYZING,
      -40,
      new Date('2024-01-01'),
      undefined,
      undefined,
      storagePath,
      undefined,
      segments,
    );

    mockRepository.findById.mockResolvedValue(video);
    mockRepository.update.mockResolvedValue(video);
    mockProcessingService.removeSegments.mockResolvedValue(processedPath);

    const input: VideoTrimmingInput = { videoId };

    // Act
    const result = await this.useCase.execute(input);

    // Assert
    expect(result.segmentsRemoved).toBe(1);
    expect(result.durationRemoved).toBe(5);
  }

  /**
   * Test: Should handle many silent segments (stress test)
   */
  async testShouldHandleManySilentSegments(
    mockRepository: jest.Mocked<IVideoRepository>,
    mockProcessingService: jest.Mocked<IVideoProcessingService>,
    mockStorageService: jest.Mocked<IStorageService>,
  ): Promise<void> {
    // Arrange - 50 segments
    const videoId = '123e4567-e89b-12d3-a456-426614174000';
    const storagePath = '/uploads/long-video.mp4';
    const processedPath = '/processed/long-video-trimmed.mp4';

    // Create 50 non-overlapping segments
    const segments = Array.from({ length: 50 }, (_, i) => {
      const start = i * 10;
      return SilentSegment.create(start, start + 2); // 2-second segments
    });

    const video = Video.load(
      videoId,
      'long-video.mp4',
      VideoFormat.create('mp4'),
      1024 * 1024 * 100, // 100MB
      VideoStatus.ANALYZING,
      -40,
      new Date('2024-01-01'),
      undefined,
      undefined,
      storagePath,
      undefined,
      segments,
    );

    mockRepository.findById.mockResolvedValue(video);
    mockRepository.update.mockResolvedValue(video);
    mockProcessingService.removeSegments.mockResolvedValue(processedPath);

    const input: VideoTrimmingInput = { videoId };

    // Act
    const result = await this.useCase.execute(input);

    // Assert
    expect(result.segmentsRemoved).toBe(50);
    expect(result.durationRemoved).toBe(100); // 50 * 2 seconds
  }

  /**
   * Test: Should validate empty videoId
   */
  async testShouldValidateEmptyVideoId(): Promise<void> {
    // Arrange
    const input: VideoTrimmingInput = { videoId: '' };

    // Act & Assert
    await expect(this.useCase.execute(input)).rejects.toThrow();
  }

  /**
   * Test: Should validate null videoId
   */
  async testShouldValidateNullVideoId(): Promise<void> {
    // Arrange
    const input: VideoTrimmingInput = { videoId: null as any };

    // Act & Assert
    await expect(this.useCase.execute(input)).rejects.toThrow();
  }

  /**
   * Test: Should validate undefined videoId
   */
  async testShouldValidateUndefinedVideoId(): Promise<void> {
    // Arrange
    const input: VideoTrimmingInput = { videoId: undefined as any };

    // Act & Assert
    await expect(this.useCase.execute(input)).rejects.toThrow();
  }

  /**
   * Test: Should validate whitespace-only videoId
   */
  async testShouldValidateWhitespaceVideoId(): Promise<void> {
    // Arrange
    const input: VideoTrimmingInput = { videoId: '   ' };

    // Act & Assert
    await expect(this.useCase.execute(input)).rejects.toThrow();
  }

  /**
   * Test: Should handle video with MOV format
   */
  async testShouldHandleMovFormat(
    mockRepository: jest.Mocked<IVideoRepository>,
    mockProcessingService: jest.Mocked<IVideoProcessingService>,
    mockStorageService: jest.Mocked<IStorageService>,
  ): Promise<void> {
    // Arrange
    const videoId = '123e4567-e89b-12d3-a456-426614174000';
    const storagePath = '/uploads/video.mov';
    const processedPath = '/processed/video-trimmed.mov';
    const segments = [SilentSegment.create(10, 15)];

    const video = Video.load(
      videoId,
      'test-video.mov',
      VideoFormat.create('mov'),
      1024 * 1024 * 10,
      VideoStatus.ANALYZING,
      -40,
      new Date('2024-01-01'),
      undefined,
      undefined,
      storagePath,
      undefined,
      segments,
    );

    mockRepository.findById.mockResolvedValue(video);
    mockRepository.update.mockResolvedValue(video);
    mockProcessingService.removeSegments.mockResolvedValue(processedPath);

    const input: VideoTrimmingInput = { videoId };

    // Act
    const result = await this.useCase.execute(input);

    // Assert
    expect(result.videoMetadata.format).toBe('mov');
    expect(result.processedStoragePath).toContain('.mov');
  }

  /**
   * Test: Should calculate percentage removed correctly
   */
  async testShouldCalculatePercentageRemoved(
    mockRepository: jest.Mocked<IVideoRepository>,
    mockProcessingService: jest.Mocked<IVideoProcessingService>,
    mockStorageService: jest.Mocked<IStorageService>,
  ): Promise<void> {
    // Arrange
    const videoId = '123e4567-e89b-12d3-a456-426614174000';
    const storagePath = '/uploads/video.mp4';
    const processedPath = '/processed/video-trimmed.mp4';

    // Video is 100 seconds, removing 20 seconds = 20%
    const segments = [
      SilentSegment.create(10, 20), // 10 seconds
      SilentSegment.create(50, 60), // 10 seconds
    ];

    const video = Video.load(
      videoId,
      'test-video.mp4',
      VideoFormat.create('mp4'),
      1024 * 1024 * 10,
      VideoStatus.ANALYZING,
      -40,
      new Date('2024-01-01'),
      undefined,
      undefined,
      storagePath,
      undefined,
      segments,
    );

    mockRepository.findById.mockResolvedValue(video);
    mockRepository.update.mockResolvedValue(video);
    mockProcessingService.removeSegments.mockResolvedValue(processedPath);
    mockProcessingService.getMetadata.mockResolvedValue({
      duration: 100,
      width: 1920,
      height: 1080,
      codec: 'h264',
      audioCodec: 'aac',
      frameRate: 30,
      bitrate: 5000000,
    });

    const input: VideoTrimmingInput = { videoId };

    // Act
    const result = await this.useCase.execute(input);

    // Assert
    expect(result.durationRemoved).toBe(20);
    expect(result.originalDuration).toBe(100);
    expect(result.processedDuration).toBe(80);
    expect(result.percentageRemoved).toBeCloseTo(20, 1);
  }

  /**
   * Test: Should handle segments at video boundaries
   */
  async testShouldHandleSegmentsAtBoundaries(
    mockRepository: jest.Mocked<IVideoRepository>,
    mockProcessingService: jest.Mocked<IVideoProcessingService>,
    mockStorageService: jest.Mocked<IStorageService>,
  ): Promise<void> {
    // Arrange - segments at start and end of video
    const videoId = '123e4567-e89b-12d3-a456-426614174000';
    const storagePath = '/uploads/video.mp4';
    const processedPath = '/processed/video-trimmed.mp4';

    const segments = [
      SilentSegment.create(0, 5), // Start of video
      SilentSegment.create(95, 100), // End of video
    ];

    const video = Video.load(
      videoId,
      'test-video.mp4',
      VideoFormat.create('mp4'),
      1024 * 1024 * 10,
      VideoStatus.ANALYZING,
      -40,
      new Date('2024-01-01'),
      undefined,
      undefined,
      storagePath,
      undefined,
      segments,
    );

    mockRepository.findById.mockResolvedValue(video);
    mockRepository.update.mockResolvedValue(video);
    mockProcessingService.removeSegments.mockResolvedValue(processedPath);

    const input: VideoTrimmingInput = { videoId };

    // Act
    const result = await this.useCase.execute(input);

    // Assert
    expect(result.segmentsRemoved).toBe(2);
    expect(result.durationRemoved).toBe(10);
  }

  /**
   * Test: Should handle very short segments (boundary precision)
   */
  async testShouldHandleVeryShortSegments(
    mockRepository: jest.Mocked<IVideoRepository>,
    mockProcessingService: jest.Mocked<IVideoProcessingService>,
    mockStorageService: jest.Mocked<IStorageService>,
  ): Promise<void> {
    // Arrange - segments less than 1 second
    const videoId = '123e4567-e89b-12d3-a456-426614174000';
    const storagePath = '/uploads/video.mp4';
    const processedPath = '/processed/video-trimmed.mp4';

    const segments = [
      SilentSegment.create(10.0, 10.1), // 0.1 seconds
      SilentSegment.create(20.0, 20.5), // 0.5 seconds
      SilentSegment.create(30.0, 30.001), // 0.001 seconds
    ];

    const video = Video.load(
      videoId,
      'test-video.mp4',
      VideoFormat.create('mp4'),
      1024 * 1024 * 10,
      VideoStatus.ANALYZING,
      -40,
      new Date('2024-01-01'),
      undefined,
      undefined,
      storagePath,
      undefined,
      segments,
    );

    mockRepository.findById.mockResolvedValue(video);
    mockRepository.update.mockResolvedValue(video);
    mockProcessingService.removeSegments.mockResolvedValue(processedPath);

    const input: VideoTrimmingInput = { videoId };

    // Act
    const result = await this.useCase.execute(input);

    // Assert
    expect(result.segmentsRemoved).toBe(3);
    expect(result.durationRemoved).toBeCloseTo(0.601, 3);
  }

  /**
   * Test: Should preserve original video filename in metadata
   */
  async testShouldPreserveOriginalFilename(
    mockRepository: jest.Mocked<IVideoRepository>,
    mockProcessingService: jest.Mocked<IVideoProcessingService>,
    mockStorageService: jest.Mocked<IStorageService>,
  ): Promise<void> {
    // Arrange
    const videoId = '123e4567-e89b-12d3-a456-426614174000';
    const originalFilename = 'My Special Video (2024).mp4';
    const storagePath = '/uploads/video.mp4';
    const processedPath = '/processed/video-trimmed.mp4';
    const segments = [SilentSegment.create(10, 15)];

    const video = Video.load(
      videoId,
      originalFilename,
      VideoFormat.create('mp4'),
      1024 * 1024 * 10,
      VideoStatus.ANALYZING,
      -40,
      new Date('2024-01-01'),
      undefined,
      undefined,
      storagePath,
      undefined,
      segments,
    );

    mockRepository.findById.mockResolvedValue(video);
    mockRepository.update.mockResolvedValue(video);
    mockProcessingService.removeSegments.mockResolvedValue(processedPath);

    const input: VideoTrimmingInput = { videoId };

    // Act
    const result = await this.useCase.execute(input);

    // Assert
    expect(result.videoMetadata.filename).toBe(originalFilename);
  }

  /**
   * Test: Should handle large video files
   */
  async testShouldHandleLargeVideoFiles(
    mockRepository: jest.Mocked<IVideoRepository>,
    mockProcessingService: jest.Mocked<IVideoProcessingService>,
    mockStorageService: jest.Mocked<IStorageService>,
  ): Promise<void> {
    // Arrange - 500MB file (at limit)
    const videoId = '123e4567-e89b-12d3-a456-426614174000';
    const storagePath = '/uploads/large-video.mp4';
    const processedPath = '/processed/large-video-trimmed.mp4';
    const segments = [SilentSegment.create(10, 15)];

    const video = Video.load(
      videoId,
      'large-video.mp4',
      VideoFormat.create('mp4'),
      500 * 1024 * 1024, // 500MB
      VideoStatus.ANALYZING,
      -40,
      new Date('2024-01-01'),
      undefined,
      undefined,
      storagePath,
      undefined,
      segments,
    );

    mockRepository.findById.mockResolvedValue(video);
    mockRepository.update.mockResolvedValue(video);
    mockProcessingService.removeSegments.mockResolvedValue(processedPath);

    const input: VideoTrimmingInput = { videoId };

    // Act
    const result = await this.useCase.execute(input);

    // Assert
    expect(result).toBeDefined();
    expect(result.videoMetadata.sizeBytes).toBe(500 * 1024 * 1024);
  }
}

/**
 * Jest Test Suite
 *
 * Export test runner function for coder agent to execute with real implementation.
 */
export function createTestSuite(
  useCase: IVideoTrimmingUseCase,
  mockRepository: jest.Mocked<IVideoRepository>,
  mockProcessingService: jest.Mocked<IVideoProcessingService>,
  mockStorageService: jest.Mocked<IStorageService>,
) {
  const tests = new VideoTrimmingUseCaseTests(useCase);

  describe('VideoTrimmingUseCase', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    describe('Happy Path', () => {
      it('should successfully trim video with valid input', async () => {
        await tests.testShouldTrimVideoSuccessfully(
          mockRepository,
          mockProcessingService,
          mockStorageService,
        );
      });

      it('should handle single silent segment', async () => {
        await tests.testShouldHandleSingleSilentSegment(
          mockRepository,
          mockProcessingService,
          mockStorageService,
        );
      });

      it('should handle many silent segments', async () => {
        await tests.testShouldHandleManySilentSegments(
          mockRepository,
          mockProcessingService,
          mockStorageService,
        );
      });
    });

    describe('Validation Errors', () => {
      it('should throw VideoNotFoundError when video does not exist', async () => {
        await tests.testShouldThrowVideoNotFoundError(mockRepository);
      });

      it('should throw VideoNotReadyForTrimmingError when video status is not ANALYZING', async () => {
        await tests.testShouldThrowVideoNotReadyForTrimmingError(
          mockRepository,
        );
      });

      it('should throw error when video is already completed', async () => {
        await tests.testShouldThrowErrorWhenVideoAlreadyCompleted(
          mockRepository,
        );
      });

      it('should throw NoSilentSegmentsError when video has no segments', async () => {
        await tests.testShouldThrowNoSilentSegmentsError(mockRepository);
      });

      it('should validate empty videoId', async () => {
        await tests.testShouldValidateEmptyVideoId();
      });

      it('should validate null videoId', async () => {
        await tests.testShouldValidateNullVideoId();
      });

      it('should validate undefined videoId', async () => {
        await tests.testShouldValidateUndefinedVideoId();
      });

      it('should validate whitespace-only videoId', async () => {
        await tests.testShouldValidateWhitespaceVideoId();
      });
    });

    describe('File Access Errors', () => {
      it('should throw VideoFileNotAccessibleError when storage path is missing', async () => {
        await tests.testShouldThrowVideoFileNotAccessibleErrorWhenPathMissing(
          mockRepository,
        );
      });
    });

    describe('Processing Errors', () => {
      it('should throw VideoTrimmingError when FFmpeg processing fails', async () => {
        await tests.testShouldThrowVideoTrimmingErrorOnFFmpegFailure(
          mockRepository,
          mockProcessingService,
          mockStorageService,
        );
      });
    });

    describe('Edge Cases', () => {
      it('should handle video with MOV format', async () => {
        await tests.testShouldHandleMovFormat(
          mockRepository,
          mockProcessingService,
          mockStorageService,
        );
      });

      it('should calculate percentage removed correctly', async () => {
        await tests.testShouldCalculatePercentageRemoved(
          mockRepository,
          mockProcessingService,
          mockStorageService,
        );
      });

      it('should handle segments at video boundaries', async () => {
        await tests.testShouldHandleSegmentsAtBoundaries(
          mockRepository,
          mockProcessingService,
          mockStorageService,
        );
      });

      it('should handle very short segments', async () => {
        await tests.testShouldHandleVeryShortSegments(
          mockRepository,
          mockProcessingService,
          mockStorageService,
        );
      });

      it('should preserve original filename in metadata', async () => {
        await tests.testShouldPreserveOriginalFilename(
          mockRepository,
          mockProcessingService,
          mockStorageService,
        );
      });

      it('should handle large video files', async () => {
        await tests.testShouldHandleLargeVideoFiles(
          mockRepository,
          mockProcessingService,
          mockStorageService,
        );
      });
    });
  });
}

// Spy on mock methods to enable jest mock functions
jest.spyOn(mockVideoRepository, 'findById');
jest.spyOn(mockVideoRepository, 'update');
jest.spyOn(mockVideoRepository, 'save');
jest.spyOn(mockVideoProcessingService, 'removeSegments');
jest.spyOn(mockVideoProcessingService, 'getMetadata');
jest.spyOn(mockVideoProcessingService, 'detectSilence');
jest.spyOn(mockStorageService, 'getPath');

// Run the test suite with actual implementation
beforeEach(() => {
  mockVideoRepository.reset();
  mockVideoProcessingService.reset();
  mockStorageService.reset();
  jest.clearAllMocks();
});

createTestSuite(
  videoTrimmingUseCase,
  mockVideoRepository as any,
  mockVideoProcessingService as any,
  mockStorageService as any,
);
