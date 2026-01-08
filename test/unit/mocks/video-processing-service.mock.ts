import {
  IVideoProcessingService,
  VideoMetadata,
} from '../../../src/usecases/interfaces/video-processing.service.interface';
import { SilentSegment } from '../../../src/domains/core/video/value-objects/silent-segment.vo';

/**
 * MockVideoProcessingService
 *
 * In-memory mock implementation of IVideoProcessingService for unit testing.
 * Simulates FFmpeg operations without actual video processing.
 */
export class MockVideoProcessingService implements IVideoProcessingService {
  private metadataMap: Map<string, VideoMetadata> = new Map();

  async detectSilence(
    _videoPath: string,
    _thresholdDb: number,
    _minDuration?: number,
  ): Promise<SilentSegment[]> {
    // Mock implementation - returns predefined segments
    return [];
  }

  async removeSegments(
    videoPath: string,
    segments: SilentSegment[],
    outputPath: string,
  ): Promise<string> {
    // Mock implementation - returns output path
    return outputPath;
  }

  async getMetadata(videoPath: string): Promise<VideoMetadata> {
    // Return cached metadata if available
    if (this.metadataMap.has(videoPath)) {
      return this.metadataMap.get(videoPath)!;
    }

    // Default metadata
    return {
      duration: 100,
      width: 1920,
      height: 1080,
      codec: 'h264',
      audioCodec: 'aac',
      frameRate: 30,
      bitrate: 5000000,
    };
  }

  async extractAudio(videoPath: string, outputPath: string): Promise<string> {
    // Mock implementation - returns audio path
    return outputPath;
  }

  async validateVideoFile(_videoPath: string): Promise<boolean> {
    // Mock implementation - always valid
    return true;
  }

  /**
   * Test helper: Set metadata for specific path
   */
  setMetadata(videoPath: string, metadata: VideoMetadata): void {
    this.metadataMap.set(videoPath, metadata);
  }

  /**
   * Test helper: Reset state between tests
   */
  reset(): void {
    this.metadataMap.clear();
  }
}
