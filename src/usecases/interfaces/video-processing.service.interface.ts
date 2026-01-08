import { SilentSegment } from '../../domains/core/video/value-objects/silent-segment.vo';

/**
 * IVideoProcessingService
 *
 * Output port interface for video processing operations using FFmpeg.
 * Defines contract for silence detection and video trimming.
 *
 * This is an OUTPUT PORT (driven adapter interface) - it defines what
 * the use case layer needs from external video processing systems.
 *
 * Implementation resides in interface-adapters layer (services).
 */
export interface IVideoProcessingService {
  /**
   * Detect silent segments in video's audio track
   *
   * @param videoPath - Path to video file
   * @param thresholdDb - Silence threshold in decibels (e.g., -40)
   * @param minDuration - Minimum silence duration in seconds to detect (default: 0.5)
   * @returns Promise resolving to array of detected silent segments
   */
  detectSilence(
    videoPath: string,
    thresholdDb: number,
    minDuration?: number,
  ): Promise<SilentSegment[]>;

  /**
   * Remove silent segments from video
   *
   * @param videoPath - Path to input video file
   * @param segments - Silent segments to remove
   * @param outputPath - Path for output video file
   * @returns Promise resolving to output file path
   */
  removeSegments(
    videoPath: string,
    segments: SilentSegment[],
    outputPath: string,
  ): Promise<string>;

  /**
   * Get video metadata (duration, resolution, codec, etc.)
   *
   * @param videoPath - Path to video file
   * @returns Promise resolving to video metadata
   */
  getMetadata(videoPath: string): Promise<VideoMetadata>;

  /**
   * Extract audio from video
   *
   * @param videoPath - Path to video file
   * @param outputPath - Path for output audio file
   * @returns Promise resolving to audio file path
   */
  extractAudio(videoPath: string, outputPath: string): Promise<string>;

  /**
   * Validate video file format
   *
   * @param videoPath - Path to video file
   * @returns Promise resolving to true if valid
   */
  validateVideoFile(videoPath: string): Promise<boolean>;
}

/**
 * Video metadata structure
 */
export interface VideoMetadata {
  duration: number; // Duration in seconds
  width: number; // Video width in pixels
  height: number; // Video height in pixels
  codec: string; // Video codec (e.g., 'h264')
  audioCodec: string; // Audio codec (e.g., 'aac')
  frameRate: number; // Frames per second
  bitrate: number; // Bitrate in bits per second
}
