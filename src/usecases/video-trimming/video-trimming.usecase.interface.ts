/**
 * IVideoTrimmingUseCase Interface
 *
 * Input port for video trimming use case.
 * Defines contract for removing detected silent segments from a video.
 *
 * This is an INPUT PORT (driving adapter interface) - controllers/APIs
 * implement this interface to invoke the use case.
 */
export interface IVideoTrimmingUseCase {
  /**
   * Execute video trimming operation
   *
   * @param input - Trimming request containing video ID
   * @returns Promise resolving to trimming result with processed video path
   * @throws VideoNotFoundError if video does not exist
   * @throws VideoNotReadyForTrimmingError if video is not in ANALYZING status
   * @throws NoSilentSegmentsError if video has no segments to remove
   * @throws VideoFileNotAccessibleError if video file cannot be accessed
   * @throws VideoTrimmingError if FFmpeg processing fails
   */
  execute(input: VideoTrimmingInput): Promise<VideoTrimmingOutput>;
}

/**
 * Input DTO for video trimming
 */
export interface VideoTrimmingInput {
  /**
   * Video ID (UUID) to process
   */
  videoId: string;
}

/**
 * Output DTO for video trimming
 */
export interface VideoTrimmingOutput {
  /**
   * Video ID
   */
  videoId: string;

  /**
   * New video status after trimming
   */
  status: string;

  /**
   * Number of silent segments removed
   */
  segmentsRemoved: number;

  /**
   * Total duration removed (in seconds)
   */
  durationRemoved: number;

  /**
   * Original video duration (in seconds)
   */
  originalDuration: number;

  /**
   * Processed video duration after trimming (in seconds)
   */
  processedDuration: number;

  /**
   * Percentage of video duration removed
   */
  percentageRemoved: number;

  /**
   * Storage path for processed video
   */
  processedStoragePath: string;

  /**
   * Video metadata
   */
  videoMetadata: {
    filename: string;
    format: string;
    sizeBytes: number;
  };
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
 * Error thrown when video is not in correct state for trimming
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
 * Error thrown when video has no silent segments to remove
 */
export class NoSilentSegmentsError extends Error {
  constructor(videoId: string) {
    super(
      `Video ${videoId} has no silent segments to remove. Run silence detection first.`,
    );
    this.name = 'NoSilentSegmentsError';
  }
}

/**
 * Error thrown when video file is not accessible
 */
export class VideoFileNotAccessibleError extends Error {
  constructor(videoId: string, storagePath: string) {
    super(
      `Video file not accessible for video ${videoId}. Storage path: ${storagePath}`,
    );
    this.name = 'VideoFileNotAccessibleError';
  }
}

/**
 * Error thrown when video trimming fails
 */
export class VideoTrimmingError extends Error {
  public readonly originalError?: Error;

  constructor(message: string, originalError?: Error) {
    super(message);
    this.name = 'VideoTrimmingError';
    this.originalError = originalError;
  }
}
