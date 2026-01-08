import {
  IVideoTrimmingUseCase,
  VideoTrimmingInput,
  VideoTrimmingOutput,
  VideoNotFoundError,
  VideoNotReadyForTrimmingError,
  NoSilentSegmentsError,
  VideoFileNotAccessibleError,
  VideoTrimmingError,
} from './video-trimming.usecase.interface';
import { IVideoRepository } from '../../domains/core/video/repositories/video.repository.interface';
import { IVideoProcessingService } from '../interfaces/video-processing.service.interface';
import { IStorageService } from '../interfaces/storage.service.interface';
import { VideoStatus } from '../../domains/core/video/enums/video-status.enum';

/**
 * VideoTrimmingUseCase
 *
 * Use case implementation for trimming videos by removing detected silent segments.
 * Orchestrates video retrieval, validation, processing, and state updates.
 *
 * Business Rules:
 * - Video must exist in repository
 * - Video must be in ANALYZING status
 * - Video must have silent segments detected
 * - Video file must be accessible (storagePath set)
 * - Status transitions: ANALYZING → TRIMMING → COMPLETED (or FAILED)
 *
 * Clean Architecture:
 * - Depends on abstractions (repository and service interfaces)
 * - No framework dependencies
 * - Business logic orchestration only
 */
export class VideoTrimmingUseCase implements IVideoTrimmingUseCase {
  constructor(
    private readonly videoRepository: IVideoRepository,
    private readonly videoProcessingService: IVideoProcessingService,
    private readonly storageService: IStorageService,
  ) {}

  /**
   * Execute video trimming operation
   *
   * @param input - Trimming request containing video ID
   * @returns Promise resolving to trimming result
   * @throws VideoNotFoundError if video does not exist
   * @throws VideoNotReadyForTrimmingError if video is not in ANALYZING status
   * @throws NoSilentSegmentsError if video has no segments to remove
   * @throws VideoFileNotAccessibleError if video file cannot be accessed
   * @throws VideoTrimmingError if FFmpeg processing fails
   */
  async execute(input: VideoTrimmingInput): Promise<VideoTrimmingOutput> {
    // Validate input
    this._validateInput(input);

    // 1. Load video from repository
    const video = await this.videoRepository.findById(input.videoId);

    if (!video) {
      throw new VideoNotFoundError(input.videoId);
    }

    // 2. Validate video is in ANALYZING status
    if (video.status !== VideoStatus.ANALYZING) {
      throw new VideoNotReadyForTrimmingError(input.videoId, video.status);
    }

    // 3. Validate video has silent segments
    if (!video.hasSilentSegments()) {
      throw new NoSilentSegmentsError(input.videoId);
    }

    // 4. Validate video file exists (storagePath is set)
    if (!video.storagePath) {
      throw new VideoFileNotAccessibleError(input.videoId, 'undefined');
    }

    // 5. Get full filesystem path from storage service
    const fullVideoPath = this.storageService.getPath(video.storagePath);

    // Calculate metrics before processing
    const segmentsToRemove = Array.from(video.silentSegments);
    const durationRemoved = video.getTotalSilenceDuration();

    // 6. Get original video metadata for duration (before trimming)
    let originalDuration: number;
    try {
      const metadata =
        await this.videoProcessingService.getMetadata(fullVideoPath);
      originalDuration = metadata.duration;
    } catch (error) {
      // Mark video as failed if metadata retrieval fails
      video.markAsFailed(
        `Failed to get video metadata: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      await this.videoRepository.update(video);

      throw new VideoTrimmingError(
        `Failed to get metadata for video ${input.videoId}`,
        error instanceof Error ? error : undefined,
      );
    }

    try {
      // 7. Update video status: ANALYZING → TRIMMING
      video.markAsTrimming();
      await this.videoRepository.update(video);

      // 8. Generate output path for trimmed video
      const outputPath = this._generateOutputPath(
        video.storagePath,
        video.format.value,
      );

      // 9. Call videoProcessingService.removeSegments()
      const processedPath = await this.videoProcessingService.removeSegments(
        fullVideoPath,
        segmentsToRemove,
        outputPath,
      );

      // 10. Update video status: TRIMMING → COMPLETED
      video.markAsCompleted(processedPath);
      await this.videoRepository.update(video);

      // 11. Calculate processed duration
      const processedDuration = originalDuration - durationRemoved;

      // 12. Calculate percentage removed
      const percentageRemoved =
        originalDuration > 0 ? (durationRemoved / originalDuration) * 100 : 0;

      // 13. Return output DTO
      return {
        videoId: video.id,
        status: video.status,
        segmentsRemoved: segmentsToRemove.length,
        durationRemoved,
        originalDuration,
        processedDuration,
        percentageRemoved,
        processedStoragePath: processedPath,
        videoMetadata: {
          filename: video.originalFilename,
          format: video.format.value,
          sizeBytes: video.sizeBytes,
        },
      };
    } catch (error) {
      // Handle processing errors
      const errorMessage =
        error instanceof Error
          ? `Video trimming failed: ${error.message}`
          : 'Video trimming failed: Unknown error';

      // Mark video as failed
      video.markAsFailed(errorMessage);
      await this.videoRepository.update(video);

      // Throw VideoTrimmingError
      throw new VideoTrimmingError(
        errorMessage,
        error instanceof Error ? error : undefined,
      );
    }
  }

  /**
   * Validate input DTO
   *
   * @param input - Video trimming input
   * @throws Error if validation fails
   */
  private _validateInput(input: VideoTrimmingInput): void {
    if (!input.videoId) {
      throw new Error('videoId is required');
    }

    if (typeof input.videoId !== 'string') {
      throw new Error('videoId must be a string');
    }

    if (input.videoId.trim() === '') {
      throw new Error('videoId cannot be empty or whitespace');
    }
  }

  /**
   * Generate output path for trimmed video
   *
   * @param inputPath - Original video path
   * @param format - Video format extension
   * @returns Output path with "trimmed" suffix
   */
  private _generateOutputPath(inputPath: string, format: string): string {
    // Extract directory and filename
    const lastSlashIndex = inputPath.lastIndexOf('/');
    const directory = inputPath.substring(0, lastSlashIndex + 1);
    const filename = inputPath.substring(lastSlashIndex + 1);

    // Remove extension
    const extensionIndex = filename.lastIndexOf('.');
    const nameWithoutExtension =
      extensionIndex > 0 ? filename.substring(0, extensionIndex) : filename;

    // Generate output path with "trimmed" suffix
    return `${directory}${nameWithoutExtension}-trimmed.${format}`;
  }
}
