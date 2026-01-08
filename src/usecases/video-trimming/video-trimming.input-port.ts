/**
 * VideoTrimmingUseCase Input Port
 *
 * Use case for trimming silent segments from videos after silence detection.
 * This is the second phase of the silence removal pipeline.
 *
 * Flow:
 * 1. Validate video exists and is ready for trimming (status: ANALYZING)
 * 2. Check that silent segments were detected
 * 3. Use IVideoProcessingService to remove segments via FFmpeg
 * 4. Update video status to COMPLETED
 * 5. Return processing results
 */

/**
 * Input DTO for video trimming operation
 */
export interface VideoTrimmingInput {
  /**
   * ID of video to trim (must have status ANALYZING with detected segments)
   */
  videoId: string;
}

/**
 * Output DTO for video trimming operation
 */
export interface VideoTrimmingOutput {
  /**
   * Video ID that was processed
   */
  videoId: string;

  /**
   * Final video status after trimming
   */
  status: string;

  /**
   * Number of silent segments removed
   */
  segmentsRemoved: number;

  /**
   * Total duration removed in seconds
   */
  durationRemoved: number;

  /**
   * Storage path of processed video file
   */
  processedPath: string;

  /**
   * Original video file size in bytes
   */
  originalSizeBytes: number;

  /**
   * Processed video file size in bytes
   */
  processedSizeBytes?: number;

  /**
   * Time taken for processing in milliseconds
   */
  processingTimeMs: number;

  /**
   * Original video duration in seconds
   */
  originalDuration?: number;

  /**
   * Final video duration after trimming in seconds
   */
  finalDuration?: number;
}

/**
 * Input port interface for video trimming use case
 */
export interface IVideoTrimmingInputPort {
  /**
   * Execute video trimming operation
   *
   * @param input - Video trimming parameters
   * @returns Promise resolving to trimming results
   * @throws VideoNotFoundError if video doesn't exist
   * @throws VideoNotReadyForTrimmingError if video status is not ANALYZING
   * @throws NoSilentSegmentsError if no segments were detected
   * @throws VideoTrimmingError if FFmpeg processing fails
   */
  execute(input: VideoTrimmingInput): Promise<VideoTrimmingOutput>;
}

/**
 * Error thrown when video is not found
 */
export class VideoNotFoundError extends Error {
  constructor(videoId: string) {
    super(`Video not found: ${videoId}`);
    this.name = 'VideoNotFoundError';
  }
}

/**
 * Error thrown when video is not ready for trimming
 * (wrong status - must be ANALYZING)
 */
export class VideoNotReadyForTrimmingError extends Error {
  constructor(videoId: string, currentStatus: string) {
    super(
      `Video ${videoId} is not ready for trimming. Current status: ${currentStatus}. Expected: ANALYZING`,
    );
    this.name = 'VideoNotReadyForTrimmingError';
  }
}

/**
 * Error thrown when no silent segments are available to remove
 */
export class NoSilentSegmentsError extends Error {
  constructor(videoId: string) {
    super(
      `Video ${videoId} has no silent segments detected. Cannot perform trimming.`,
    );
    this.name = 'NoSilentSegmentsError';
  }
}

/**
 * Error thrown when video trimming operation fails
 */
export class VideoTrimmingError extends Error {
  constructor(videoId: string, reason: string) {
    super(`Failed to trim video ${videoId}: ${reason}`);
    this.name = 'VideoTrimmingError';
  }
}
