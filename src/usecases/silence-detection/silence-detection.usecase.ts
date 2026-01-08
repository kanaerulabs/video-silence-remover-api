import {
  ISilenceDetectionUseCase,
  SilenceDetectionInput,
  SilenceDetectionOutput,
  SilentSegmentDto,
  VideoNotFoundError,
  VideoNotReadyError,
  SilenceDetectionError,
  VideoFileNotAccessibleError,
} from './silence-detection.usecase.interface';
import { IVideoRepository } from '../../domains/core/video/repositories/video.repository.interface';
import { IVideoProcessingService } from '../interfaces/video-processing.service.interface';
import { IStorageService } from '../interfaces/storage.service.interface';
import { VideoStatus } from '../../domains/core/video/enums/video-status.enum';
import { Video } from '../../domains/core/video/entities/video.entity';
import { SilentSegment } from '../../domains/core/video/value-objects/silent-segment.vo';

/**
 * SilenceDetectionUseCase
 *
 * Orchestrates silence detection workflow:
 * 1. Load video from repository
 * 2. Validate video is in UPLOADED status
 * 3. Transition video to ANALYZING status
 * 4. Run FFmpeg silence detection
 * 5. Record detected segments on video entity
 * 6. Persist updated video
 * 7. Return detection results
 *
 * Follows Clean Architecture:
 * - Input port interface defines contract
 * - Dependencies injected via constructor
 * - Domain entities enforce business rules
 */
export class SilenceDetectionUseCase implements ISilenceDetectionUseCase {
  // Default minimum silence duration in seconds
  private static readonly DEFAULT_MIN_SILENCE_DURATION = 0.5;

  constructor(
    private readonly videoRepository: IVideoRepository,
    private readonly videoProcessingService: IVideoProcessingService,
    private readonly storageService: IStorageService,
  ) {}

  /**
   * Execute silence detection
   *
   * @param input - Detection request
   * @returns Promise resolving to detection result
   * @throws VideoNotFoundError if video does not exist
   * @throws VideoNotReadyError if video is not in UPLOADED status
   * @throws SilenceDetectionError if FFmpeg processing fails
   */
  async execute(input: SilenceDetectionInput): Promise<SilenceDetectionOutput> {
    // STEP 1: Load video from repository
    const video = await this.videoRepository.findById(input.videoId);

    if (!video) {
      throw new VideoNotFoundError(input.videoId);
    }

    // STEP 2: Validate video is in UPLOADED status
    if (video.status !== VideoStatus.UPLOADED) {
      throw new VideoNotReadyError(input.videoId, video.status);
    }

    // STEP 3: Validate video file exists
    if (!video.storagePath) {
      throw new VideoFileNotAccessibleError(input.videoId, 'No storage path');
    }

    // STEP 4: Get full filesystem path from storage service
    const fullVideoPath = this.storageService.getPath(video.storagePath);

    // STEP 5: Transition to ANALYZING status
    video.markAsAnalyzing();

    // Persist status change
    await this.videoRepository.update(video);

    // STEP 6: Determine silence threshold
    // Use provided threshold, or fall back to video's stored threshold
    const silenceThreshold = input.silenceThreshold ?? video.silenceThreshold;
    const minSilenceDuration =
      input.minSilenceDuration ??
      SilenceDetectionUseCase.DEFAULT_MIN_SILENCE_DURATION;

    // STEP 7: Run FFmpeg silence detection
    let detectedSegments: SilentSegment[];
    let videoMetadata: { duration: number };

    try {
      // Get video metadata for duration
      videoMetadata =
        await this.videoProcessingService.getMetadata(fullVideoPath);

      // Detect silence
      detectedSegments = await this.videoProcessingService.detectSilence(
        fullVideoPath,
        silenceThreshold,
        minSilenceDuration,
      );
    } catch (error) {
      // Mark video as failed if detection fails
      video.markAsFailed(
        `Silence detection failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      await this.videoRepository.update(video);

      throw new SilenceDetectionError(
        `Failed to detect silence in video ${input.videoId}`,
        error instanceof Error ? error : undefined,
      );
    }

    // STEP 7: Record detected segments on video entity
    video.recordSilentSegments(detectedSegments);

    // STEP 8: Persist updated video
    const updatedVideo = await this.videoRepository.update(video);

    // STEP 9: Build and return output DTO
    return this.buildOutput(
      updatedVideo,
      silenceThreshold,
      detectedSegments,
      videoMetadata.duration,
    );
  }

  /**
   * Build output DTO from video entity and detection results
   */
  private buildOutput(
    video: Video,
    silenceThreshold: number,
    segments: SilentSegment[],
    videoDuration: number,
  ): SilenceDetectionOutput {
    // Map segments to DTOs
    const segmentDtos: SilentSegmentDto[] = segments.map((segment) => ({
      startTime: segment.startTime,
      endTime: segment.endTime,
      duration: segment.duration,
      humanReadable: segment.toHumanReadable(),
    }));

    // Calculate total silence duration
    const totalSilenceDuration = segments.reduce(
      (total, segment) => total + segment.duration,
      0,
    );

    return {
      videoId: video.id,
      status: video.status,
      silenceThreshold,
      silentSegments: segmentDtos,
      totalSilenceDuration,
      silentSegmentCount: segments.length,
      videoMetadata: {
        filename: video.originalFilename,
        format: video.format.value,
        duration: videoDuration,
        sizeBytes: video.sizeBytes,
      },
    };
  }
}
