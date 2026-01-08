/**
 * ISilenceDetectionUseCase Interface
 *
 * Input port for silence detection use case.
 * Defines contract for detecting silent segments in a video's audio track.
 *
 * This is an INPUT PORT (driving adapter interface) - controllers/APIs
 * implement this interface to invoke the use case.
 */
export interface ISilenceDetectionUseCase {
  /**
   * Execute silence detection on a video
   *
   * @param input - Detection request containing video ID and optional threshold
   * @returns Promise resolving to detection result with silent segments
   * @throws VideoNotFoundError if video does not exist
   * @throws VideoNotReadyError if video is not in UPLOADED status
   * @throws SilenceDetectionError if FFmpeg processing fails
   */
  execute(input: SilenceDetectionInput): Promise<SilenceDetectionOutput>;
}

/**
 * Input DTO for silence detection
 */
export interface SilenceDetectionInput {
  /**
   * Video ID (UUID) to analyze
   */
  videoId: string;

  /**
   * Optional silence threshold in dB (default: use video's stored threshold)
   * More negative = quieter sounds detected as silence
   * Range: -60 to -20 dB
   */
  silenceThreshold?: number;

  /**
   * Optional minimum silence duration in seconds (default: 0.5)
   * Silence shorter than this is ignored
   */
  minSilenceDuration?: number;
}

/**
 * Output DTO for silence detection
 */
export interface SilenceDetectionOutput {
  /**
   * Video ID
   */
  videoId: string;

  /**
   * New video status after detection
   */
  status: string;

  /**
   * Silence threshold used for detection (in dB)
   */
  silenceThreshold: number;

  /**
   * Detected silent segments
   */
  silentSegments: SilentSegmentDto[];

  /**
   * Total duration of all silent segments (in seconds)
   */
  totalSilenceDuration: number;

  /**
   * Number of silent segments detected
   */
  silentSegmentCount: number;

  /**
   * Video metadata
   */
  videoMetadata: {
    filename: string;
    format: string;
    duration: number;
    sizeBytes: number;
  };
}

/**
 * Silent segment representation in output
 */
export interface SilentSegmentDto {
  /**
   * Segment start time in seconds
   */
  startTime: number;

  /**
   * Segment end time in seconds
   */
  endTime: number;

  /**
   * Segment duration in seconds
   */
  duration: number;

  /**
   * Human-readable format (MM:SS.mmm - MM:SS.mmm)
   */
  humanReadable: string;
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
 * Error thrown when video is not in correct state for detection
 */
export class VideoNotReadyError extends Error {
  constructor(videoId: string, currentStatus: string) {
    super(
      `Video ${videoId} is not ready for silence detection. Current status: ${currentStatus}. Expected: UPLOADED`,
    );
    this.name = 'VideoNotReadyError';
  }
}

/**
 * Error thrown when silence detection fails
 */
export class SilenceDetectionError extends Error {
  public readonly originalError?: Error;

  constructor(message: string, originalError?: Error) {
    super(message);
    this.name = 'SilenceDetectionError';
    this.originalError = originalError;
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
