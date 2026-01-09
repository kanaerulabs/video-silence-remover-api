import { Injectable } from '@nestjs/common';
import ffmpeg from 'fluent-ffmpeg';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import { randomUUID } from 'crypto';
import {
  IVideoProcessingService,
  VideoMetadata,
} from '../../../usecases/interfaces/video-processing.service.interface';
import { SilentSegment } from '../../../domains/core/video/value-objects/silent-segment.vo';

/**
 * FFmpegVideoProcessingService
 *
 * Concrete implementation of IVideoProcessingService using FFmpeg.
 * Handles video processing operations:
 * - Silence detection using silencedetect audio filter
 * - Segment removal using ffmpeg trim and concat
 * - Metadata extraction
 * - Audio extraction
 *
 * Design Pattern: Adapter Pattern
 * - Adapts FFmpeg CLI tool to our application's interface
 * - Encapsulates FFmpeg-specific logic
 */
@Injectable()
export class FFmpegVideoProcessingService implements IVideoProcessingService {
  // Default minimum silence duration in seconds
  private static readonly DEFAULT_MIN_SILENCE_DURATION = 0.5;

  // Maximum segments to process in a single FFmpeg operation
  // Prevents OOM kills by limiting memory usage
  // Reduced to 3 for Railway's 512MB memory limit
  private static readonly CHUNK_SIZE = 3;

  /**
   * Detect silent segments in video's audio track
   *
   * Uses FFmpeg's silencedetect audio filter to analyze audio.
   * Filter outputs silence_start and silence_end timestamps.
   *
   * @param videoPath - Path to video file
   * @param thresholdDb - Silence threshold in decibels (e.g., -40)
   * @param minDuration - Minimum silence duration in seconds (default: 0.5)
   * @returns Promise resolving to array of detected silent segments
   */
  async detectSilence(
    videoPath: string,
    thresholdDb: number,
    minDuration: number = FFmpegVideoProcessingService.DEFAULT_MIN_SILENCE_DURATION,
  ): Promise<SilentSegment[]> {
    // Validate inputs
    if (!videoPath) {
      throw new Error('Video path is required');
    }

    // Check file exists
    try {
      await fs.access(videoPath);
    } catch {
      throw new Error(`Video file not found: ${videoPath}`);
    }

    return new Promise((resolve, reject) => {
      const segments: SilentSegment[] = [];
      let currentStart: number | null = null;

      // Build FFmpeg command for silence detection
      // -af silencedetect: Apply silence detection audio filter
      // noise=<dB>: Silence threshold
      // d=<seconds>: Minimum silence duration
      // -f null -: Output to null (we only need the filter output)
      const command = ffmpeg(videoPath)
        .audioFilters(`silencedetect=noise=${thresholdDb}dB:d=${minDuration}`)
        .outputOptions(['-f', 'null'])
        .output('-');

      // Capture stderr output (FFmpeg outputs filter results to stderr)
      command.on('stderr', (stderrLine: string) => {
        // Parse silence_start events
        // Format: [silencedetect @ ...] silence_start: 1.234
        const startMatch = stderrLine.match(/silence_start:\s*([\d.]+)/);
        if (startMatch) {
          currentStart = parseFloat(startMatch[1]);
        }

        // Parse silence_end events
        // Format: [silencedetect @ ...] silence_end: 5.678 | silence_duration: 4.444
        const endMatch = stderrLine.match(/silence_end:\s*([\d.]+)/);
        if (endMatch && currentStart !== null) {
          const endTime = parseFloat(endMatch[1]);

          // Round to 3 decimal places (millisecond precision)
          const roundedStart = Math.round(currentStart * 1000) / 1000;
          const roundedEnd = Math.round(endTime * 1000) / 1000;

          try {
            // Create SilentSegment value object
            const segment = SilentSegment.create(roundedStart, roundedEnd);
            segments.push(segment);
          } catch (error) {
            // Skip invalid segments (e.g., end <= start due to rounding)
            console.warn(
              `Skipping invalid segment: ${roundedStart} - ${roundedEnd}`,
              error,
            );
          }

          currentStart = null;
        }
      });

      command.on('error', (err: Error) => {
        reject(new Error(`FFmpeg silence detection failed: ${err.message}`));
      });

      command.on('end', () => {
        // Sort segments by start time
        segments.sort((a, b) => a.startTime - b.startTime);
        resolve(segments);
      });

      command.run();
    });
  }

  /**
   * Remove silent segments from video
   *
   * Uses FFmpeg complex filter to:
   * 1. Split video into non-silent segments
   * 2. Concatenate segments together
   *
   * For videos with many segments (>CHUNK_SIZE), uses chunked processing
   * to prevent OOM kills by limiting memory usage.
   *
   * @param videoPath - Path to input video file
   * @param segments - Silent segments to remove
   * @param outputPath - Path for output video file
   * @returns Promise resolving to output file path
   */
  async removeSegments(
    videoPath: string,
    segments: SilentSegment[],
    outputPath: string,
  ): Promise<string> {
    // Validate inputs
    if (!videoPath) {
      throw new Error('Video path is required');
    }

    if (!outputPath) {
      throw new Error('Output path is required');
    }

    // Check file exists
    try {
      await fs.access(videoPath);
    } catch {
      throw new Error(`Video file not found: ${videoPath}`);
    }

    // If no segments to remove, just copy the file
    if (segments.length === 0) {
      await fs.copyFile(videoPath, outputPath);
      return outputPath;
    }

    // Get video duration for the last segment
    const metadata = await this.getMetadata(videoPath);
    const duration = metadata.duration;

    // Sort segments by start time
    const sortedSegments = [...segments].sort(
      (a, b) => a.startTime - b.startTime,
    );

    // Build list of non-silent segments (parts to keep)
    const keepSegments: Array<{ start: number; end: number }> = [];
    let currentPosition = 0;

    for (const segment of sortedSegments) {
      // Add non-silent segment before this silent segment
      if (currentPosition < segment.startTime) {
        keepSegments.push({
          start: currentPosition,
          end: segment.startTime,
        });
      }
      currentPosition = segment.endTime;
    }

    // Add final segment after last silent segment
    if (currentPosition < duration) {
      keepSegments.push({
        start: currentPosition,
        end: duration,
      });
    }

    // If nothing to keep, throw error
    if (keepSegments.length === 0) {
      throw new Error('All content would be removed - aborting');
    }

    // Use fast path for small segment counts, chunked processing for large
    if (keepSegments.length <= FFmpegVideoProcessingService.CHUNK_SIZE) {
      return this.processSingleChunk(videoPath, keepSegments, outputPath);
    } else {
      return this.processChunkedSegments(videoPath, keepSegments, outputPath);
    }
  }

  /**
   * Process all segments in a single FFmpeg operation (fast path)
   *
   * @param videoPath - Path to input video file
   * @param keepSegments - Segments to keep
   * @param outputPath - Path for output video file
   * @returns Promise resolving to output file path
   */
  private processSingleChunk(
    videoPath: string,
    keepSegments: Array<{ start: number; end: number }>,
    outputPath: string,
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      // Build complex filter for trimming and concatenating
      // For each segment: trim video and audio, then concatenate
      const filterParts: string[] = [];
      const concatInputs: string[] = [];

      keepSegments.forEach((seg, index) => {
        // Trim video
        filterParts.push(
          `[0:v]trim=start=${seg.start}:end=${seg.end},setpts=PTS-STARTPTS[v${index}]`,
        );
        // Trim audio
        filterParts.push(
          `[0:a]atrim=start=${seg.start}:end=${seg.end},asetpts=PTS-STARTPTS[a${index}]`,
        );
        concatInputs.push(`[v${index}][a${index}]`);
      });

      // Concatenate all segments
      const concatFilter = `${concatInputs.join('')}concat=n=${keepSegments.length}:v=1:a=1[outv][outa]`;
      filterParts.push(concatFilter);

      const complexFilter = filterParts.join(';');

      const command = ffmpeg(videoPath)
        .complexFilter(complexFilter)
        .outputOptions([
          '-map', '[outv]',
          '-map', '[outa]',
          '-threads', '1',  // Limit to single thread to reduce memory
        ])
        .output(outputPath);

      command.on('error', (err: Error) => {
        reject(new Error(`FFmpeg segment removal failed: ${err.message}`));
      });

      command.on('end', () => {
        resolve(outputPath);
      });

      command.run();
    });
  }

  /**
   * Process segments in chunks to prevent OOM kills
   *
   * Strategy:
   * 1. Split keepSegments into chunks of CHUNK_SIZE
   * 2. Process each chunk separately, writing to intermediate files
   * 3. Concatenate all intermediate files using FFmpeg concat demuxer
   * 4. Clean up intermediate files
   *
   * @param videoPath - Path to input video file
   * @param keepSegments - Segments to keep
   * @param outputPath - Path for output video file
   * @returns Promise resolving to output file path
   */
  private async processChunkedSegments(
    videoPath: string,
    keepSegments: Array<{ start: number; end: number }>,
    outputPath: string,
  ): Promise<string> {
    const tempDir = path.join(os.tmpdir(), `ffmpeg-chunks-${randomUUID()}`);
    const chunkFiles: string[] = [];

    try {
      // Create temp directory
      await fs.mkdir(tempDir, { recursive: true });

      // Split segments into chunks
      const chunks = this.chunkArray(
        keepSegments,
        FFmpegVideoProcessingService.CHUNK_SIZE,
      );

      // Process each chunk
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const chunkFile = path.join(tempDir, `chunk_${i}.mp4`);
        await this.processChunk(videoPath, chunk, chunkFile, i);
        chunkFiles.push(chunkFile);
      }

      // Concatenate all chunk files
      if (chunkFiles.length === 1) {
        // Single chunk: just copy the file
        await fs.copyFile(chunkFiles[0], outputPath);
      } else {
        // Multiple chunks: use concat demuxer
        await this.concatenateFiles(chunkFiles, outputPath);
      }

      return outputPath;
    } finally {
      // Clean up temp directory and all intermediate files
      await this.cleanupFiles(chunkFiles);
      try {
        await fs.rmdir(tempDir);
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  /**
   * Split array into chunks of specified size
   *
   * @param array - Array to split
   * @param size - Chunk size
   * @returns Array of chunks
   */
  private chunkArray<T>(array: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += size) {
      chunks.push(array.slice(i, i + size));
    }
    return chunks;
  }

  /**
   * Process a single chunk of segments
   *
   * @param videoPath - Path to input video file
   * @param segments - Segments in this chunk
   * @param outputPath - Path for chunk output file
   * @param chunkIndex - Index of this chunk (for labeling)
   * @returns Promise resolving when chunk is processed
   */
  private processChunk(
    videoPath: string,
    segments: Array<{ start: number; end: number }>,
    outputPath: string,
    chunkIndex: number,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const filterParts: string[] = [];
      const concatInputs: string[] = [];

      segments.forEach((seg, index) => {
        // Trim video
        filterParts.push(
          `[0:v]trim=start=${seg.start}:end=${seg.end},setpts=PTS-STARTPTS[v${index}]`,
        );
        // Trim audio
        filterParts.push(
          `[0:a]atrim=start=${seg.start}:end=${seg.end},asetpts=PTS-STARTPTS[a${index}]`,
        );
        concatInputs.push(`[v${index}][a${index}]`);
      });

      // Concatenate segments in this chunk
      const concatFilter = `${concatInputs.join('')}concat=n=${segments.length}:v=1:a=1[outv][outa]`;
      filterParts.push(concatFilter);

      const complexFilter = filterParts.join(';');

      const command = ffmpeg(videoPath)
        .complexFilter(complexFilter)
        .outputOptions([
          '-map', '[outv]',
          '-map', '[outa]',
          '-threads', '1',  // Limit to single thread to reduce memory
        ])
        .output(outputPath);

      command.on('error', (err: Error) => {
        reject(
          new Error(
            `FFmpeg chunk ${chunkIndex} processing failed: ${err.message}`,
          ),
        );
      });

      command.on('end', () => {
        resolve();
      });

      command.run();
    });
  }

  /**
   * Concatenate multiple video files using FFmpeg concat demuxer
   *
   * @param filePaths - Paths to files to concatenate
   * @param outputPath - Path for concatenated output
   * @returns Promise resolving when concatenation is complete
   */
  private async concatenateFiles(
    filePaths: string[],
    outputPath: string,
  ): Promise<void> {
    // Create concat list file
    const concatListPath = path.join(
      os.tmpdir(),
      `concat-list-${randomUUID()}.txt`,
    );

    try {
      // Write concat list file
      // Format: file '/path/to/file1.mp4'
      const concatList = filePaths
        .map((filePath) => `file '${filePath}'`)
        .join('\n');
      await fs.writeFile(concatListPath, concatList, 'utf-8');

      // Run FFmpeg concat demuxer
      await new Promise<void>((resolve, reject) => {
        const command = ffmpeg()
          .input(concatListPath)
          .inputOptions(['-f', 'concat', '-safe', '0'])
          .outputOptions(['-c', 'copy'])
          .output(outputPath);

        command.on('error', (err: Error) => {
          reject(new Error(`FFmpeg concatenation failed: ${err.message}`));
        });

        command.on('end', () => {
          resolve();
        });

        command.run();
      });
    } finally {
      // Clean up concat list file
      try {
        await fs.unlink(concatListPath);
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  /**
   * Clean up temporary files
   *
   * @param filePaths - Paths to files to delete
   */
  private async cleanupFiles(filePaths: string[]): Promise<void> {
    await Promise.allSettled(
      filePaths.map(async (filePath) => {
        try {
          await fs.unlink(filePath);
        } catch {
          // Ignore errors - file may not exist
        }
      }),
    );
  }

  /**
   * Get video metadata (duration, resolution, codec, etc.)
   *
   * @param videoPath - Path to video file
   * @returns Promise resolving to video metadata
   */
  async getMetadata(videoPath: string): Promise<VideoMetadata> {
    // Validate input
    if (!videoPath) {
      throw new Error('Video path is required');
    }

    // Check file exists
    try {
      await fs.access(videoPath);
    } catch {
      throw new Error(`Video file not found: ${videoPath}`);
    }

    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(videoPath, (err, metadata) => {
        if (err) {
          reject(new Error(`FFmpeg probe failed: ${err.message}`));
          return;
        }

        // Find video and audio streams
        const videoStream = metadata.streams.find(
          (s) => s.codec_type === 'video',
        );
        const audioStream = metadata.streams.find(
          (s) => s.codec_type === 'audio',
        );

        if (!videoStream) {
          reject(new Error('No video stream found'));
          return;
        }

        // Extract metadata
        const result: VideoMetadata = {
          duration: metadata.format.duration || 0,
          width: videoStream.width || 0,
          height: videoStream.height || 0,
          codec: videoStream.codec_name || 'unknown',
          audioCodec: audioStream?.codec_name || 'unknown',
          frameRate: this.parseFrameRate(videoStream.r_frame_rate),
          bitrate: metadata.format.bit_rate
            ? typeof metadata.format.bit_rate === 'number'
              ? metadata.format.bit_rate
              : parseInt(String(metadata.format.bit_rate), 10)
            : 0,
        };

        resolve(result);
      });
    });
  }

  /**
   * Extract audio from video
   *
   * @param videoPath - Path to video file
   * @param outputPath - Path for output audio file
   * @returns Promise resolving to audio file path
   */
  async extractAudio(videoPath: string, outputPath: string): Promise<string> {
    // Validate inputs
    if (!videoPath) {
      throw new Error('Video path is required');
    }

    if (!outputPath) {
      throw new Error('Output path is required');
    }

    // Check file exists
    try {
      await fs.access(videoPath);
    } catch {
      throw new Error(`Video file not found: ${videoPath}`);
    }

    return new Promise((resolve, reject) => {
      const command = ffmpeg(videoPath)
        .noVideo()
        .audioCodec('aac')
        .output(outputPath);

      command.on('error', (err: Error) => {
        reject(new Error(`FFmpeg audio extraction failed: ${err.message}`));
      });

      command.on('end', () => {
        resolve(outputPath);
      });

      command.run();
    });
  }

  /**
   * Validate video file format
   *
   * @param videoPath - Path to video file
   * @returns Promise resolving to true if valid
   */
  async validateVideoFile(videoPath: string): Promise<boolean> {
    try {
      const metadata = await this.getMetadata(videoPath);
      // Valid if we can read metadata and it has duration
      return metadata.duration > 0;
    } catch {
      return false;
    }
  }

  /**
   * Parse frame rate from FFmpeg format (e.g., "30/1" or "29.97")
   */
  private parseFrameRate(frameRateStr?: string): number {
    if (!frameRateStr) {
      return 0;
    }

    // Handle fractional format "30/1" or "30000/1001"
    if (frameRateStr.includes('/')) {
      const [num, denom] = frameRateStr.split('/').map(Number);
      if (denom && denom !== 0) {
        return num / denom;
      }
    }

    // Handle decimal format
    return parseFloat(frameRateStr) || 0;
  }
}
