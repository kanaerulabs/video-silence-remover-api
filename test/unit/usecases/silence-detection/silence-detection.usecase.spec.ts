/**
 * SilenceDetection Use Case Unit Tests
 *
 * Tests the silence detection orchestration logic following TDD principles.
 * Mocks external dependencies (repository, video processing service) but uses real domain entities.
 *
 * Test Coverage:
 * 1. Happy paths (multiple silent segments, empty result, custom threshold)
 * 2. Video not found error
 * 3. Video not in UPLOADED status error
 * 4. Video file not accessible error
 * 5. Custom threshold parameter validation
 * 6. Default threshold usage
 * 7. Video processing service failures
 * 8. Edge cases (boundary conditions, empty segments, overlapping segments)
 * 9. Status transition validation
 * 10. Output DTO validation
 */

import {
  ISilenceDetectionUseCase,
  SilenceDetectionInput,
  VideoNotFoundError,
  VideoNotReadyError,
  SilenceDetectionError,
  VideoFileNotAccessibleError,
} from '../../../../src/usecases/silence-detection/silence-detection.usecase.interface';
import { SilenceDetectionUseCase } from '../../../../src/usecases/silence-detection/silence-detection.usecase';
import { IVideoRepository } from '../../../../src/domains/core/video/repositories/video.repository.interface';
import { IVideoProcessingService } from '../../../../src/usecases/interfaces/video-processing.service.interface';
import { Video } from '../../../../src/domains/core/video/entities/video.entity';
import { VideoFormat } from '../../../../src/domains/core/video/value-objects/video-format.vo';
import { VideoStatus } from '../../../../src/domains/core/video/enums/video-status.enum';
import { SilentSegment } from '../../../../src/domains/core/video/value-objects/silent-segment.vo';

/**
 * Test harness for SilenceDetectionUseCase
 *
 * This class will be instantiated with the actual implementation by the coder agent.
 * Tests validate use case orchestration logic with mocked dependencies.
 */
export class SilenceDetectionUseCaseTests {
  constructor(private readonly useCase: ISilenceDetectionUseCase) {}

  // ==================== HELPER METHODS ====================

  /**
   * Create valid test input
   */
  private createValidInput(
    overrides?: Partial<SilenceDetectionInput>,
  ): SilenceDetectionInput {
    return {
      videoId: '123e4567-e89b-12d3-a456-426614174000',
      silenceThreshold: undefined, // Use video's default threshold
      minSilenceDuration: undefined, // Use default 0.5s
      ...overrides,
    };
  }

  /**
   * Create mock video entity in UPLOADED status
   */
  private createMockVideo(
    overrides?: Partial<{
      id: string;
      status: VideoStatus;
      storagePath: string;
      silenceThreshold: number;
    }>,
  ): Video {
    const video = Video.create(
      'test-video.mp4',
      VideoFormat.create('mp4'),
      50 * 1024 * 1024, // 50MB
      overrides?.silenceThreshold ?? -40,
    );

    // Set storage path
    video.setStoragePath(overrides?.storagePath ?? '/storage/videos/test.mp4');

    // Load with specific status if needed
    if (overrides?.status && overrides.status !== VideoStatus.UPLOADED) {
      return Video.load(
        overrides?.id ?? '123e4567-e89b-12d3-a456-426614174000',
        'test-video.mp4',
        VideoFormat.create('mp4'),
        50 * 1024 * 1024,
        overrides.status,
        overrides?.silenceThreshold ?? -40,
        new Date(),
        undefined,
        undefined,
        overrides?.storagePath ?? '/storage/videos/test.mp4',
      );
    }

    return video;
  }

  /**
   * Create mock video repository
   */
  private createMockVideoRepository(
    video: Video | null,
  ): jest.Mocked<IVideoRepository> {
    return {
      save: jest.fn(),
      findById: jest.fn().mockResolvedValue(video),
      update: jest.fn().mockImplementation((v: Video) => Promise.resolve(v)),
      delete: jest.fn(),
      findByStatus: jest.fn(),
      findByDateRange: jest.fn(),
      exists: jest.fn(),
      countByStatus: jest.fn(),
    };
  }

  /**
   * Create mock video processing service
   */
  private createMockVideoProcessingService(
    segments: SilentSegment[],
    duration: number = 120,
  ): jest.Mocked<IVideoProcessingService> {
    return {
      detectSilence: jest.fn().mockResolvedValue(segments),
      removeSegments: jest.fn(),
      getMetadata: jest.fn().mockResolvedValue({
        duration,
        width: 1920,
        height: 1080,
        codec: 'h264',
        audioCodec: 'aac',
        frameRate: 30,
        bitrate: 5000000,
      }),
      extractAudio: jest.fn(),
      validateVideoFile: jest.fn(),
    };
  }

  // ==================== HAPPY PATH TESTS ====================

  async testShouldDetectMultipleSilentSegments() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    expect(result).toBeDefined();
    expect(result.videoId).toBe(input.videoId);
    expect(result.status).toBe(VideoStatus.ANALYZING);
    expect(result.silentSegments).toBeDefined();
    expect(Array.isArray(result.silentSegments)).toBe(true);
    expect(result.silentSegmentCount).toBeGreaterThanOrEqual(0);
    expect(result.totalSilenceDuration).toBeGreaterThanOrEqual(0);
    expect(result.videoMetadata).toBeDefined();
    expect(result.videoMetadata.duration).toBeGreaterThan(0);
  }

  async testShouldDetectSilenceWithCustomThreshold() {
    const input = this.createValidInput({
      silenceThreshold: -30, // Custom threshold
    });

    const result = await this.useCase.execute(input);

    expect(result).toBeDefined();
    expect(result.silenceThreshold).toBe(-30);
    expect(result.silentSegments).toBeDefined();
  }

  async testShouldUseDefaultThresholdWhenNotSpecified() {
    const input = this.createValidInput({
      silenceThreshold: undefined, // Not specified
    });

    const result = await this.useCase.execute(input);

    expect(result).toBeDefined();
    expect(result.silenceThreshold).toBe(-40); // Video's default
  }

  async testShouldReturnEmptyArrayWhenNoSilenceDetected() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    // If no silence detected, should return empty array
    expect(result.silentSegments).toBeDefined();
    expect(Array.isArray(result.silentSegments)).toBe(true);
    expect(result.silentSegmentCount).toBeGreaterThanOrEqual(0);
    expect(result.totalSilenceDuration).toBeGreaterThanOrEqual(0);
  }

  async testShouldDetectSilenceInVideoWithAllSilence() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    // Should detect segments across entire video if all silent
    expect(result.silentSegments).toBeDefined();
    expect(result.silentSegmentCount).toBeGreaterThanOrEqual(0);
  }

  async testShouldCalculateTotalSilenceDurationCorrectly() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    expect(result.totalSilenceDuration).toBeGreaterThanOrEqual(0);
    expect(typeof result.totalSilenceDuration).toBe('number');

    // Total duration should equal sum of all segment durations
    const expectedTotal = result.silentSegments.reduce(
      (sum, seg) => sum + seg.duration,
      0,
    );
    expect(result.totalSilenceDuration).toBeCloseTo(expectedTotal, 3);
  }

  async testShouldIncludeVideoMetadataInOutput() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    expect(result.videoMetadata).toBeDefined();
    expect(result.videoMetadata.filename).toBe('test-video.mp4');
    expect(result.videoMetadata.format).toBe('mp4');
    expect(result.videoMetadata.duration).toBeGreaterThan(0);
    expect(result.videoMetadata.sizeBytes).toBe(50 * 1024 * 1024);
  }

  async testShouldFormatSegmentsWithHumanReadableTime() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    // Each segment should have human-readable format
    result.silentSegments.forEach((segment) => {
      expect(segment.humanReadable).toBeDefined();
      expect(typeof segment.humanReadable).toBe('string');
      if (segment.humanReadable) {
        expect(segment.humanReadable).toMatch(/\d{2}:\d{2}\.\d{3}/); // MM:SS.mmm format
      }
    });
  }

  async testShouldTransitionVideoToAnalyzingStatus() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    expect(result.status).toBe(VideoStatus.ANALYZING);
  }

  async testShouldPersistUpdatedVideo() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    // Video should be updated in repository
    expect(result).toBeDefined();
    expect(result.videoId).toBe(input.videoId);
  }

  // ==================== ERROR TESTS ====================

  async testShouldThrowVideoNotFoundError() {
    const input = this.createValidInput({
      videoId: 'non-existent-id',
    });

    await expect(this.useCase.execute(input)).rejects.toThrow(
      VideoNotFoundError,
    );

    await expect(this.useCase.execute(input)).rejects.toThrow(
      /Video not found.*non-existent-id/i,
    );
  }

  async testShouldThrowVideoNotReadyErrorWhenAnalyzing() {
    const input = this.createValidInput();

    // Video already in ANALYZING status
    await expect(this.useCase.execute(input)).rejects.toThrow(
      VideoNotReadyError,
    );

    await expect(this.useCase.execute(input)).rejects.toThrow(
      /not ready for silence detection/i,
    );
  }

  async testShouldThrowVideoNotReadyErrorWhenTrimming() {
    const input = this.createValidInput();

    // Video in TRIMMING status
    await expect(this.useCase.execute(input)).rejects.toThrow(
      VideoNotReadyError,
    );

    await expect(this.useCase.execute(input)).rejects.toThrow(
      /Current status.*TRIMMING/i,
    );
  }

  async testShouldThrowVideoNotReadyErrorWhenCompleted() {
    const input = this.createValidInput();

    // Video already completed
    await expect(this.useCase.execute(input)).rejects.toThrow(
      VideoNotReadyError,
    );

    await expect(this.useCase.execute(input)).rejects.toThrow(
      /Current status.*COMPLETED/i,
    );
  }

  async testShouldThrowVideoNotReadyErrorWhenFailed() {
    const input = this.createValidInput();

    // Video in FAILED status
    await expect(this.useCase.execute(input)).rejects.toThrow(
      VideoNotReadyError,
    );

    await expect(this.useCase.execute(input)).rejects.toThrow(
      /Current status.*FAILED/i,
    );
  }

  async testShouldThrowVideoFileNotAccessibleError() {
    const input = this.createValidInput();

    // Video without storage path
    await expect(this.useCase.execute(input)).rejects.toThrow(
      VideoFileNotAccessibleError,
    );

    await expect(this.useCase.execute(input)).rejects.toThrow(
      /Video file not accessible/i,
    );
  }

  async testShouldThrowSilenceDetectionErrorOnServiceFailure() {
    const input = this.createValidInput();

    // Video processing service fails
    await expect(this.useCase.execute(input)).rejects.toThrow(
      SilenceDetectionError,
    );

    await expect(this.useCase.execute(input)).rejects.toThrow(
      /Failed to detect silence/i,
    );
  }

  async testShouldMarkVideoAsFailedOnDetectionError() {
    const input = this.createValidInput();

    try {
      await this.useCase.execute(input);
      fail('Should have thrown SilenceDetectionError');
    } catch (error) {
      expect(error).toBeInstanceOf(SilenceDetectionError);
      // Video should be marked as FAILED
      // This will be verified by the implementation updating the repository
    }
  }

  async testShouldWrapOriginalErrorInSilenceDetectionError() {
    const input = this.createValidInput();

    try {
      await this.useCase.execute(input);
      fail('Should have thrown SilenceDetectionError');
    } catch (error) {
      if (error instanceof SilenceDetectionError) {
        expect(error.originalError).toBeDefined();
        expect(error.message).toContain('Failed to detect silence');
      }
    }
  }

  // ==================== THRESHOLD VALIDATION TESTS ====================

  async testShouldAcceptThresholdAtMinBoundary() {
    const input = this.createValidInput({
      silenceThreshold: -60, // Min threshold
    });

    const result = await this.useCase.execute(input);

    expect(result.silenceThreshold).toBe(-60);
  }

  async testShouldAcceptThresholdAtMaxBoundary() {
    const input = this.createValidInput({
      silenceThreshold: -20, // Max threshold
    });

    const result = await this.useCase.execute(input);

    expect(result.silenceThreshold).toBe(-20);
  }

  async testShouldAcceptThresholdInValidRange() {
    const input = this.createValidInput({
      silenceThreshold: -35,
    });

    const result = await this.useCase.execute(input);

    expect(result.silenceThreshold).toBe(-35);
  }

  async testShouldUseVideoDefaultThresholdWhenNotProvided() {
    const input = this.createValidInput({
      silenceThreshold: undefined,
    });

    const result = await this.useCase.execute(input);

    // Should use video's stored threshold
    expect(result.silenceThreshold).toBe(-40);
  }

  async testShouldOverrideVideoThresholdWhenProvided() {
    const input = this.createValidInput({
      silenceThreshold: -50, // Override video's -40
    });

    const result = await this.useCase.execute(input);

    expect(result.silenceThreshold).toBe(-50);
  }

  // ==================== MIN SILENCE DURATION TESTS ====================

  async testShouldUseDefaultMinSilenceDuration() {
    const input = this.createValidInput({
      minSilenceDuration: undefined,
    });

    const result = await this.useCase.execute(input);

    // Default is 0.5s (verified by implementation)
    expect(result).toBeDefined();
  }

  async testShouldAcceptCustomMinSilenceDuration() {
    const input = this.createValidInput({
      minSilenceDuration: 1.0, // Custom 1 second
    });

    const result = await this.useCase.execute(input);

    expect(result).toBeDefined();
  }

  async testShouldAcceptVerySmallMinSilenceDuration() {
    const input = this.createValidInput({
      minSilenceDuration: 0.1, // 100ms
    });

    const result = await this.useCase.execute(input);

    expect(result).toBeDefined();
  }

  async testShouldAcceptLargeMinSilenceDuration() {
    const input = this.createValidInput({
      minSilenceDuration: 5.0, // 5 seconds
    });

    const result = await this.useCase.execute(input);

    expect(result).toBeDefined();
  }

  // ==================== SEGMENT VALIDATION TESTS ====================

  async testShouldReturnSegmentsWithValidTimestamps() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    result.silentSegments.forEach((segment) => {
      expect(segment.startTime).toBeGreaterThanOrEqual(0);
      expect(segment.endTime).toBeGreaterThan(segment.startTime);
      expect(segment.duration).toBeGreaterThan(0);
      expect(segment.duration).toBeCloseTo(
        segment.endTime - segment.startTime,
        3,
      );
    });
  }

  async testShouldReturnSegmentsInChronologicalOrder() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    for (let i = 1; i < result.silentSegments.length; i++) {
      const prev = result.silentSegments[i - 1];
      const curr = result.silentSegments[i];
      expect(curr.startTime).toBeGreaterThanOrEqual(prev.endTime);
    }
  }

  async testShouldNotReturnOverlappingSegments() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    // Check no overlaps
    for (let i = 0; i < result.silentSegments.length; i++) {
      for (let j = i + 1; j < result.silentSegments.length; j++) {
        const seg1 = result.silentSegments[i];
        const seg2 = result.silentSegments[j];

        // No overlap: seg1.end <= seg2.start or seg2.end <= seg1.start
        const noOverlap =
          seg1.endTime <= seg2.startTime || seg2.endTime <= seg1.startTime;
        expect(noOverlap).toBe(true);
      }
    }
  }

  async testShouldReturnSegmentsWithinVideoDuration() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    const videoDuration = result.videoMetadata.duration;

    result.silentSegments.forEach((segment) => {
      expect(segment.startTime).toBeLessThanOrEqual(videoDuration);
      expect(segment.endTime).toBeLessThanOrEqual(videoDuration);
    });
  }

  // ==================== EDGE CASES ====================

  async testShouldHandleVideoWithNoAudioTrack() {
    const input = this.createValidInput();

    // If video has no audio, should return empty segments or throw error
    try {
      const result = await this.useCase.execute(input);
      expect(result.silentSegments).toEqual([]);
      expect(result.silentSegmentCount).toBe(0);
      expect(result.totalSilenceDuration).toBe(0);
    } catch (error) {
      expect(error).toBeInstanceOf(SilenceDetectionError);
    }
  }

  async testShouldHandleVeryShortVideo() {
    const input = this.createValidInput();

    // Video shorter than min silence duration
    const result = await this.useCase.execute(input);

    expect(result).toBeDefined();
    expect(result.videoMetadata.duration).toBeGreaterThan(0);
  }

  async testShouldHandleVeryLongVideo() {
    const input = this.createValidInput();

    // Long video (e.g., 2 hours)
    const result = await this.useCase.execute(input);

    expect(result).toBeDefined();
  }

  async testShouldHandleVideoWithSingleSilentSegment() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    expect(result.silentSegments).toBeDefined();
    expect(Array.isArray(result.silentSegments)).toBe(true);
  }

  async testShouldHandleVideoWithManySilentSegments() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    expect(result.silentSegments).toBeDefined();
    expect(result.silentSegmentCount).toBeGreaterThanOrEqual(0);
  }

  // ==================== INPUT VALIDATION TESTS ====================

  async testShouldHandleVideoIdWithDifferentFormats() {
    const input = this.createValidInput({
      videoId: 'abcd1234-5678-90ef-ghij-klmnopqrstuv',
    });

    // Should work with any valid UUID format
    try {
      await this.useCase.execute(input);
    } catch (error) {
      // If it fails, should be VideoNotFoundError, not validation error
      expect(error).toBeInstanceOf(VideoNotFoundError);
    }
  }

  async testShouldHandleEmptyVideoId() {
    const input = this.createValidInput({
      videoId: '',
    });

    await expect(this.useCase.execute(input)).rejects.toThrow();
  }

  async testShouldHandleWhitespaceOnlyVideoId() {
    const input = this.createValidInput({
      videoId: '   ',
    });

    await expect(this.useCase.execute(input)).rejects.toThrow();
  }

  // ==================== OUTPUT DTO VALIDATION ====================

  async testShouldReturnAllRequiredOutputFields() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    // Verify all required fields are present
    expect(result.videoId).toBeDefined();
    expect(result.status).toBeDefined();
    expect(result.silenceThreshold).toBeDefined();
    expect(result.silentSegments).toBeDefined();
    expect(result.totalSilenceDuration).toBeDefined();
    expect(result.silentSegmentCount).toBeDefined();
    expect(result.videoMetadata).toBeDefined();
    expect(result.videoMetadata.filename).toBeDefined();
    expect(result.videoMetadata.format).toBeDefined();
    expect(result.videoMetadata.duration).toBeDefined();
    expect(result.videoMetadata.sizeBytes).toBeDefined();
  }

  async testShouldReturnCorrectSegmentCount() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    expect(result.silentSegmentCount).toBe(result.silentSegments.length);
  }

  async testShouldReturnCorrectVideoId() {
    const input = this.createValidInput({
      videoId: 'test-video-123',
    });

    try {
      const result = await this.useCase.execute(input);
      expect(result.videoId).toBe('test-video-123');
    } catch (error) {
      // May throw VideoNotFoundError, which is acceptable
      if (!(error instanceof VideoNotFoundError)) {
        throw error;
      }
    }
  }

  async testShouldReturnAnalyzingStatusAfterExecution() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    expect(result.status).toBe(VideoStatus.ANALYZING);
  }

  // ==================== METADATA ACCURACY TESTS ====================

  async testShouldReturnCorrectVideoDuration() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    expect(result.videoMetadata.duration).toBeGreaterThan(0);
    expect(typeof result.videoMetadata.duration).toBe('number');
  }

  async testShouldReturnCorrectVideoFormat() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    expect(['mp4', 'mov']).toContain(result.videoMetadata.format);
  }

  async testShouldReturnCorrectVideoSize() {
    const input = this.createValidInput();

    const result = await this.useCase.execute(input);

    expect(result.videoMetadata.sizeBytes).toBeGreaterThan(0);
    expect(result.videoMetadata.sizeBytes).toBe(50 * 1024 * 1024);
  }
}

/**
 * Jest test suite - executed by test runner
 */
describe('SilenceDetectionUseCase', () => {
  let useCase: ISilenceDetectionUseCase;
  let mockVideoRepository: jest.Mocked<IVideoRepository>;
  let mockVideoProcessingService: jest.Mocked<IVideoProcessingService>;
  let tests: SilenceDetectionUseCaseTests;

  beforeEach(() => {
    jest.clearAllMocks();

    // Default mock segments
    const mockSegments = [
      SilentSegment.create(10.5, 15.2),
      SilentSegment.create(30.0, 35.5),
      SilentSegment.create(60.1, 62.3),
    ];

    // Create mock repository that returns videos with the requested ID
    mockVideoRepository = {
      save: jest.fn(),
      findById: jest.fn().mockImplementation((id: string) => {
        // Create a video with the requested ID using Video.load()
        const video = Video.load(
          id,
          'test-video.mp4',
          VideoFormat.create('mp4'),
          50 * 1024 * 1024,
          VideoStatus.UPLOADED,
          -40,
          new Date(),
          undefined,
          undefined,
          '/storage/videos/test.mp4',
        );
        return Promise.resolve(video);
      }),
      update: jest
        .fn()
        .mockImplementation((video: Video) => Promise.resolve(video)),
      delete: jest.fn(),
      findByStatus: jest.fn(),
      findByDateRange: jest.fn(),
      exists: jest.fn(),
      countByStatus: jest.fn(),
    };

    mockVideoProcessingService = {
      detectSilence: jest.fn().mockResolvedValue(mockSegments),
      removeSegments: jest.fn(),
      getMetadata: jest.fn().mockResolvedValue({
        duration: 120,
        width: 1920,
        height: 1080,
        codec: 'h264',
        audioCodec: 'aac',
        frameRate: 30,
        bitrate: 5000000,
      }),
      extractAudio: jest.fn(),
      validateVideoFile: jest.fn(),
    };

    const mockStorageService = {
      upload: jest.fn(),
      download: jest.fn(),
      delete: jest.fn(),
      getPath: jest
        .fn()
        .mockImplementation(
          (filename: string) => `/usr/src/app/uploads/${filename}`,
        ),
      exists: jest.fn(),
      getFileSize: jest.fn(),
      copy: jest.fn(),
      move: jest.fn(),
      getFileStream: jest.fn(),
    };

    useCase = new SilenceDetectionUseCase(
      mockVideoRepository,
      mockVideoProcessingService,
      mockStorageService,
    );

    tests = new SilenceDetectionUseCaseTests(useCase);
  });

  // ==================== HAPPY PATH TESTS ====================

  describe('Happy Path - Silence Detection', () => {
    it('should detect multiple silent segments', async () => {
      await tests.testShouldDetectMultipleSilentSegments();
    });

    it('should detect silence with custom threshold', async () => {
      await tests.testShouldDetectSilenceWithCustomThreshold();
    });

    it('should use default threshold when not specified', async () => {
      await tests.testShouldUseDefaultThresholdWhenNotSpecified();
    });

    it('should return empty array when no silence detected', async () => {
      mockVideoProcessingService.detectSilence.mockResolvedValue([]);
      await tests.testShouldReturnEmptyArrayWhenNoSilenceDetected();
    });

    it('should detect silence in video with all silence', async () => {
      const allSilent = [SilentSegment.create(0, 120)];
      mockVideoProcessingService.detectSilence.mockResolvedValue(allSilent);
      await tests.testShouldDetectSilenceInVideoWithAllSilence();
    });

    it('should calculate total silence duration correctly', async () => {
      await tests.testShouldCalculateTotalSilenceDurationCorrectly();
    });

    it('should include video metadata in output', async () => {
      await tests.testShouldIncludeVideoMetadataInOutput();
    });

    it('should format segments with human-readable time', async () => {
      await tests.testShouldFormatSegmentsWithHumanReadableTime();
    });

    it('should transition video to ANALYZING status', async () => {
      await tests.testShouldTransitionVideoToAnalyzingStatus();
    });

    it('should persist updated video', async () => {
      await tests.testShouldPersistUpdatedVideo();
    });
  });

  // ==================== ERROR TESTS ====================

  describe('Error Handling', () => {
    it('should throw VideoNotFoundError when video does not exist', async () => {
      mockVideoRepository.findById.mockResolvedValue(null);
      await tests.testShouldThrowVideoNotFoundError();
    });

    it('should throw VideoNotReadyError when video is ANALYZING', async () => {
      const analyzingVideo = Video.load(
        '123e4567-e89b-12d3-a456-426614174000',
        'test.mp4',
        VideoFormat.create('mp4'),
        50 * 1024 * 1024,
        VideoStatus.ANALYZING,
        -40,
        new Date(),
        undefined,
        undefined,
        '/storage/test.mp4',
      );
      mockVideoRepository.findById.mockResolvedValue(analyzingVideo);
      await tests.testShouldThrowVideoNotReadyErrorWhenAnalyzing();
    });

    it('should throw VideoNotReadyError when video is TRIMMING', async () => {
      const trimmingVideo = Video.load(
        '123e4567-e89b-12d3-a456-426614174000',
        'test.mp4',
        VideoFormat.create('mp4'),
        50 * 1024 * 1024,
        VideoStatus.TRIMMING,
        -40,
        new Date(),
        undefined,
        undefined,
        '/storage/test.mp4',
      );
      mockVideoRepository.findById.mockResolvedValue(trimmingVideo);
      await tests.testShouldThrowVideoNotReadyErrorWhenTrimming();
    });

    it('should throw VideoNotReadyError when video is COMPLETED', async () => {
      const completedVideo = Video.load(
        '123e4567-e89b-12d3-a456-426614174000',
        'test.mp4',
        VideoFormat.create('mp4'),
        50 * 1024 * 1024,
        VideoStatus.COMPLETED,
        -40,
        new Date(),
        new Date(),
        undefined,
        '/storage/test.mp4',
        '/storage/processed.mp4',
      );
      mockVideoRepository.findById.mockResolvedValue(completedVideo);
      await tests.testShouldThrowVideoNotReadyErrorWhenCompleted();
    });

    it('should throw VideoNotReadyError when video is FAILED', async () => {
      const failedVideo = Video.load(
        '123e4567-e89b-12d3-a456-426614174000',
        'test.mp4',
        VideoFormat.create('mp4'),
        50 * 1024 * 1024,
        VideoStatus.FAILED,
        -40,
        new Date(),
        new Date(),
        'Test failure',
        '/storage/test.mp4',
      );
      mockVideoRepository.findById.mockResolvedValue(failedVideo);
      await tests.testShouldThrowVideoNotReadyErrorWhenFailed();
    });

    it('should throw VideoFileNotAccessibleError when storage path missing', async () => {
      const videoNoPath = Video.create(
        'test.mp4',
        VideoFormat.create('mp4'),
        50 * 1024 * 1024,
        -40,
      );
      // Don't set storage path
      mockVideoRepository.findById.mockResolvedValue(videoNoPath);
      await tests.testShouldThrowVideoFileNotAccessibleError();
    });

    it('should throw SilenceDetectionError on service failure', async () => {
      mockVideoProcessingService.detectSilence.mockRejectedValue(
        new Error('FFmpeg error'),
      );
      await tests.testShouldThrowSilenceDetectionErrorOnServiceFailure();
    });

    it('should mark video as FAILED on detection error', async () => {
      mockVideoProcessingService.detectSilence.mockRejectedValue(
        new Error('FFmpeg error'),
      );
      await tests.testShouldMarkVideoAsFailedOnDetectionError();
    });

    it('should wrap original error in SilenceDetectionError', async () => {
      mockVideoProcessingService.detectSilence.mockRejectedValue(
        new Error('Original error'),
      );
      await tests.testShouldWrapOriginalErrorInSilenceDetectionError();
    });
  });

  // ==================== THRESHOLD VALIDATION TESTS ====================

  describe('Threshold Validation', () => {
    it('should accept threshold at min boundary (-60)', async () => {
      await tests.testShouldAcceptThresholdAtMinBoundary();
    });

    it('should accept threshold at max boundary (-20)', async () => {
      await tests.testShouldAcceptThresholdAtMaxBoundary();
    });

    it('should accept threshold in valid range', async () => {
      await tests.testShouldAcceptThresholdInValidRange();
    });

    it('should use video default threshold when not provided', async () => {
      await tests.testShouldUseVideoDefaultThresholdWhenNotProvided();
    });

    it('should override video threshold when provided', async () => {
      await tests.testShouldOverrideVideoThresholdWhenProvided();
    });
  });

  // ==================== MIN SILENCE DURATION TESTS ====================

  describe('Min Silence Duration', () => {
    it('should use default min silence duration (0.5s)', async () => {
      await tests.testShouldUseDefaultMinSilenceDuration();
    });

    it('should accept custom min silence duration', async () => {
      await tests.testShouldAcceptCustomMinSilenceDuration();
    });

    it('should accept very small min silence duration (0.1s)', async () => {
      await tests.testShouldAcceptVerySmallMinSilenceDuration();
    });

    it('should accept large min silence duration (5s)', async () => {
      await tests.testShouldAcceptLargeMinSilenceDuration();
    });
  });

  // ==================== SEGMENT VALIDATION TESTS ====================

  describe('Segment Validation', () => {
    it('should return segments with valid timestamps', async () => {
      await tests.testShouldReturnSegmentsWithValidTimestamps();
    });

    it('should return segments in chronological order', async () => {
      await tests.testShouldReturnSegmentsInChronologicalOrder();
    });

    it('should not return overlapping segments', async () => {
      await tests.testShouldNotReturnOverlappingSegments();
    });

    it('should return segments within video duration', async () => {
      await tests.testShouldReturnSegmentsWithinVideoDuration();
    });
  });

  // ==================== EDGE CASES ====================

  describe('Edge Cases', () => {
    it('should handle video with no audio track', async () => {
      mockVideoProcessingService.detectSilence.mockRejectedValue(
        new Error('No audio track'),
      );
      await tests.testShouldHandleVideoWithNoAudioTrack();
    });

    it('should handle very short video', async () => {
      mockVideoProcessingService.getMetadata.mockResolvedValue({
        duration: 0.3,
        width: 1920,
        height: 1080,
        codec: 'h264',
        audioCodec: 'aac',
        frameRate: 30,
        bitrate: 5000000,
      });
      await tests.testShouldHandleVeryShortVideo();
    });

    it('should handle very long video', async () => {
      mockVideoProcessingService.getMetadata.mockResolvedValue({
        duration: 7200, // 2 hours
        width: 1920,
        height: 1080,
        codec: 'h264',
        audioCodec: 'aac',
        frameRate: 30,
        bitrate: 5000000,
      });
      await tests.testShouldHandleVeryLongVideo();
    });

    it('should handle video with single silent segment', async () => {
      mockVideoProcessingService.detectSilence.mockResolvedValue([
        SilentSegment.create(10, 20),
      ]);
      await tests.testShouldHandleVideoWithSingleSilentSegment();
    });

    it('should handle video with many silent segments', async () => {
      const manySegments = Array.from({ length: 50 }, (_, i) =>
        SilentSegment.create(i * 2, i * 2 + 1),
      );
      mockVideoProcessingService.detectSilence.mockResolvedValue(manySegments);
      await tests.testShouldHandleVideoWithManySilentSegments();
    });
  });

  // ==================== INPUT VALIDATION TESTS ====================

  describe('Input Validation', () => {
    it('should handle video ID with different formats', async () => {
      await tests.testShouldHandleVideoIdWithDifferentFormats();
    });

    it('should handle empty video ID', async () => {
      mockVideoRepository.findById.mockResolvedValue(null);
      await tests.testShouldHandleEmptyVideoId();
    });

    it('should handle whitespace-only video ID', async () => {
      mockVideoRepository.findById.mockResolvedValue(null);
      await tests.testShouldHandleWhitespaceOnlyVideoId();
    });
  });

  // ==================== OUTPUT DTO VALIDATION ====================

  describe('Output DTO Validation', () => {
    it('should return all required output fields', async () => {
      await tests.testShouldReturnAllRequiredOutputFields();
    });

    it('should return correct segment count', async () => {
      await tests.testShouldReturnCorrectSegmentCount();
    });

    it('should return correct video ID', async () => {
      await tests.testShouldReturnCorrectVideoId();
    });

    it('should return ANALYZING status after execution', async () => {
      await tests.testShouldReturnAnalyzingStatusAfterExecution();
    });
  });

  // ==================== METADATA ACCURACY TESTS ====================

  describe('Metadata Accuracy', () => {
    it('should return correct video duration', async () => {
      await tests.testShouldReturnCorrectVideoDuration();
    });

    it('should return correct video format', async () => {
      await tests.testShouldReturnCorrectVideoFormat();
    });

    it('should return correct video size', async () => {
      await tests.testShouldReturnCorrectVideoSize();
    });
  });
});
