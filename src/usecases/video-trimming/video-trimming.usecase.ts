import {
  IVideoTrimmingInputPort,
  VideoTrimmingInput,
  VideoTrimmingOutput,
  VideoNotFoundError,
  VideoNotReadyForTrimmingError,
  NoSilentSegmentsError,
  VideoTrimmingError,
} from './video-trimming.input-port';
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
export class VideoTrimmingUseCase implements IVideoTrimmingInputPort {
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
   * @throws VideoTrimmingError if storage path missing or FFmpeg processing fails
   */
  async execute(input: VideoTrimmingInput): Promise<VideoTrimmingOutput> {
    // Validate input
    this._validateInput(input);

    const startTime = Date.now();

    // 1. Load video from repository
    const video = await this.videoRepository.findById(input.videoId);

    if (!video) {
      throw new VideoNotFoundError(input.videoId);
    }

    // 2. Validate video is in ANALYZING status
    if (video.status === VideoStatus.FAILED) {
      // Check if this is a trimming failure (from our use case) or a pre-existing failure
      if (
        video.errorMessage &&
        video.errorMessage.includes('Video trimming failed')
      ) {
        // This video failed during a previous trimming attempt
        // Extract the original error message
        const match = video.errorMessage.match(/Video trimming failed: (.+)/);
        const originalError = match ? match[1] : video.errorMessage;
        throw new VideoTrimmingError(input.videoId, originalError);
      } else {
        // This video failed in a different stage (not trimming)
        throw new VideoNotReadyForTrimmingError(input.videoId, video.status);
      }
    }

    if (video.status !== VideoStatus.ANALYZING) {
      throw new VideoNotReadyForTrimmingError(input.videoId, video.status);
    }

    // 3. Validate video has silent segments
    if (!video.hasSilentSegments()) {
      throw new NoSilentSegmentsError(input.videoId);
    }

    // 4. Validate video file exists (storagePath is set)
    if (!video.storagePath) {
      throw new VideoTrimmingError(
        input.videoId,
        'Video storage path is not set',
      );
    }

    // Store original size
    const originalSizeBytes = video.sizeBytes;

    // Resolve storage path to absolute path for FFmpeg
    const fullVideoPath = this.storageService.getPath(video.storagePath);

    // Calculate metrics before processing
    const segmentsToRemove = Array.from(video.silentSegments);
    const durationRemoved = video.getTotalSilenceDuration();

    // Get video metadata for duration tracking (optional)
    let originalDuration: number | undefined;
    let finalDuration: number | undefined;

    try {
      const metadata = await this.videoProcessingService.getMetadata(
        fullVideoPath,
      );
      originalDuration = metadata.duration;
      finalDuration = originalDuration - durationRemoved;
    } catch (error) {
      // Metadata retrieval is optional - continue without it
    }

    // Track if we successfully transitioned to TRIMMING
    let isInTrimmingStatus = false;

    try {
      // 5. Update video status: ANALYZING → TRIMMING
      video.markAsTrimming();
      isInTrimmingStatus = true;
      await this.videoRepository.update(video);

      // 6. Generate output path for trimmed video
      // Use relative path (filename only) for storage operations
      const relativeOutputPath = this._generateOutputPath(
        video.storagePath,
        video.format.value,
      );
      // Resolve to full path for FFmpeg
      const fullOutputPath = this.storageService.getPath(relativeOutputPath);

      // 7. Call videoProcessingService.removeSegments()
      await this.videoProcessingService.removeSegments(
        fullVideoPath,
        segmentsToRemove,
        fullOutputPath,
      );

      // 8. Get processed file size (use relative path for storage service)
      const processedSizeBytes =
        await this.storageService.getFileSize(relativeOutputPath);

      // 9. Update video status: TRIMMING → COMPLETED (store relative path)
      video.markAsCompleted(relativeOutputPath);
      await this.videoRepository.update(video);

      // 10. Calculate percentage removed
      const percentageRemoved = originalDuration
        ? (durationRemoved / originalDuration) * 100
        : 0;

      // 11. Return output DTO matching VideoTrimmingOutput interface
      return {
        videoId: video.id,
        status: video.status,
        segmentsRemoved: segmentsToRemove.length,
        durationRemoved,
        originalDuration: originalDuration ?? 0,
        processedDuration: finalDuration ?? 0,
        percentageRemoved,
        processedStoragePath: relativeOutputPath,
        videoMetadata: {
          filename: video.originalFilename,
          format: video.format.value,
          sizeBytes: processedSizeBytes,
        },
      };
    } catch (error) {
      // Handle processing errors
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';

      // Mark video as failed and persist the failure
      if (isInTrimmingStatus || video.status === VideoStatus.ANALYZING) {
        video.markAsFailed(`Video trimming failed: ${errorMessage}`);
        // Update repository to record the failure
        // Note: Do this in a separate try-catch so repository errors don't hide the trimming error
        try {
          await this.videoRepository.update(video);
        } catch (repositoryError) {
          // Repository update failed, but we still throw the original trimming error
        }
      }

      // Throw VideoTrimmingError
      throw new VideoTrimmingError(input.videoId, errorMessage);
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
