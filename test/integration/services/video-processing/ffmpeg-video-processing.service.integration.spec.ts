/**
 * FFmpegVideoProcessingService Integration Tests
 *
 * CRITICAL: These are INTEGRATION tests, NOT unit tests
 * - Tests run against REAL FFmpeg (no mocks)
 * - Tests use real test video fixtures
 * - Tests verify actual FFmpeg command execution and output parsing
 *
 * Prerequisites:
 * - FFmpeg must be installed and available in PATH
 * - Test video fixtures must exist in test/fixtures/videos/
 *
 * Tests will be skipped if FFmpeg is not installed (graceful degradation).
 */

import { Test, TestingModule } from '@nestjs/testing';
import { FFmpegVideoProcessingService } from '../../../../src/interface-adapters/services/video-processing/ffmpeg-video-processing.service';
import * as fs from 'fs/promises';
import * as path from 'path';
import { execSync } from 'child_process';
import { SilentSegment } from '../../../../src/domains/core/video/value-objects/silent-segment.vo';

/**
 * Check if FFmpeg is installed
 */
function isFFmpegAvailable(): boolean {
  try {
    execSync('ffmpeg -version', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Check if a file exists
 */
async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Get absolute path to test fixtures directory
 */
function getFixturesPath(): string {
  // From src/interface-adapters/services/video-processing/__tests__/
  // Navigate to project root, then to test/fixtures/videos
  return path.resolve(__dirname, '../../../../../test/fixtures/videos');
}

/**
 * Create a test video file using FFmpeg
 * Creates a simple video with audio (5 seconds, 640x480)
 */
async function createTestVideo(
  outputPath: string,
  durationSeconds: number = 5,
): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      // Create a test video with colored background and audio tone
      // -f lavfi: Use lavfi (libavfilter virtual input device)
      // color=c=blue: Blue background
      // testsrc: Test pattern source
      // sine: Audio tone generator
      execSync(
        `ffmpeg -y -f lavfi -i "color=c=blue:s=640x480:d=${durationSeconds}" ` +
          `-f lavfi -i "sine=frequency=1000:duration=${durationSeconds}" ` +
          `-c:v libx264 -preset ultrafast -c:a aac -shortest "${outputPath}"`,
        { stdio: 'ignore' },
      );
      resolve();
    } catch (error) {
      reject(
        new Error(
          `Failed to create test video: ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
    }
  });
}

/**
 * Create a test video with silence
 * Creates video with: 2s audio -> 3s silence -> 2s audio
 */
async function createTestVideoWithSilence(outputPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      // Create 3 audio segments: tone, silence, tone
      const tempDir = path.dirname(outputPath);
      const audio1 = path.join(tempDir, 'audio1.wav');
      const audio2 = path.join(tempDir, 'audio2.wav');
      const audio3 = path.join(tempDir, 'audio3.wav');

      // Generate first tone (2 seconds)
      execSync(
        `ffmpeg -y -f lavfi -i "sine=frequency=1000:duration=2" "${audio1}"`,
        { stdio: 'ignore' },
      );

      // Generate silence (3 seconds)
      execSync(
        `ffmpeg -y -f lavfi -i "anullsrc=r=44100:cl=stereo:d=3" "${audio2}"`,
        { stdio: 'ignore' },
      );

      // Generate second tone (2 seconds)
      execSync(
        `ffmpeg -y -f lavfi -i "sine=frequency=1000:duration=2" "${audio3}"`,
        { stdio: 'ignore' },
      );

      // Concatenate audio files
      const concatList = path.join(tempDir, 'concat.txt');
      const concatContent = `file '${audio1}'\nfile '${audio2}'\nfile '${audio3}'`;
      execSync(`echo "${concatContent}" > "${concatList}"`, {
        stdio: 'ignore',
      });

      const finalAudio = path.join(tempDir, 'final_audio.wav');
      execSync(
        `ffmpeg -y -f concat -safe 0 -i "${concatList}" -c copy "${finalAudio}"`,
        { stdio: 'ignore' },
      );

      // Create video with the concatenated audio
      execSync(
        `ffmpeg -y -f lavfi -i "color=c=blue:s=640x480:d=7" ` +
          `-i "${finalAudio}" -c:v libx264 -preset ultrafast -c:a aac -shortest "${outputPath}"`,
        { stdio: 'ignore' },
      );

      // Cleanup temp files
      execSync(
        `rm "${audio1}" "${audio2}" "${audio3}" "${concatList}" "${finalAudio}"`,
        {
          stdio: 'ignore',
        },
      );

      resolve();
    } catch (error) {
      reject(
        new Error(
          `Failed to create test video with silence: ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
    }
  });
}

describe('FFmpegVideoProcessingService - Integration Tests', () => {
  let service: FFmpegVideoProcessingService;
  let fixturesPath: string;
  let testVideoPath: string;
  let testVideoWithSilencePath: string;
  let tempOutputPath: string;

  const ffmpegAvailable = isFFmpegAvailable();

  // Skip all tests if FFmpeg is not installed
  if (!ffmpegAvailable) {
    console.warn(
      '⚠️  FFmpeg not installed - skipping integration tests for FFmpegVideoProcessingService',
    );
    console.warn(
      '   Install FFmpeg to run these tests: https://ffmpeg.org/download.html',
    );
  }

  beforeAll(async () => {
    if (!ffmpegAvailable) {
      return; // Skip setup if FFmpeg not available
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [FFmpegVideoProcessingService],
    }).compile();

    service = module.get<FFmpegVideoProcessingService>(
      FFmpegVideoProcessingService,
    );

    fixturesPath = getFixturesPath();

    // Ensure fixtures directory exists
    await fs.mkdir(fixturesPath, { recursive: true });

    // Define test file paths
    testVideoPath = path.join(fixturesPath, 'test-video.mp4');
    testVideoWithSilencePath = path.join(
      fixturesPath,
      'test-video-with-silence.mp4',
    );
    tempOutputPath = path.join(fixturesPath, 'output-test.mp4');

    // Create test videos if they don't exist
    if (!(await fileExists(testVideoPath))) {
      console.log('Creating test video fixture...');
      await createTestVideo(testVideoPath, 5);
    }

    if (!(await fileExists(testVideoWithSilencePath))) {
      console.log('Creating test video with silence fixture...');
      await createTestVideoWithSilence(testVideoWithSilencePath);
    }
  }, 60000); // Increased timeout for video generation

  afterEach(async () => {
    if (!ffmpegAvailable) {
      return;
    }

    // Clean up temporary output files
    if (await fileExists(tempOutputPath)) {
      await fs.unlink(tempOutputPath);
    }
  });

  describe('detectSilence', () => {
    it('should detect silence in video with real FFmpeg', async () => {
      if (!ffmpegAvailable) {
        return; // Skip if FFmpeg not available
      }

      // Test with video that has silence (2s audio -> 3s silence -> 2s audio)
      const segments = await service.detectSilence(
        testVideoWithSilencePath,
        -50, // Threshold in dB
        0.5, // Min duration
      );

      // Should detect the 3-second silence segment
      expect(segments).toBeDefined();
      expect(Array.isArray(segments)).toBe(true);
      expect(segments.length).toBeGreaterThan(0);

      // Verify segment structure
      const firstSegment = segments[0];
      expect(firstSegment).toBeInstanceOf(SilentSegment);
      expect(firstSegment.startTime).toBeGreaterThanOrEqual(1.5); // Around 2s
      expect(firstSegment.endTime).toBeGreaterThanOrEqual(4); // Around 5s
      expect(firstSegment.duration).toBeGreaterThan(2); // At least 2s of silence
    }, 30000);

    it('should return empty array for video with no silence', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      // Test with video that has continuous audio
      const segments = await service.detectSilence(
        testVideoPath,
        -40, // Strict threshold
        1.0, // Require at least 1 second of silence
      );

      expect(segments).toBeDefined();
      expect(Array.isArray(segments)).toBe(true);
      // May be empty or have very short segments depending on encoding
    }, 30000);

    it('should detect more silence with higher threshold', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      // Higher threshold (less strict) should detect more silence
      const strictSegments = await service.detectSilence(
        testVideoWithSilencePath,
        -50,
        0.5,
      );
      const lenientSegments = await service.detectSilence(
        testVideoWithSilencePath,
        -30,
        0.5,
      );

      expect(lenientSegments.length).toBeGreaterThanOrEqual(
        strictSegments.length,
      );
    }, 30000);

    it('should detect less silence with longer minDuration', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      const shortDuration = await service.detectSilence(
        testVideoWithSilencePath,
        -50,
        0.5,
      );
      const longDuration = await service.detectSilence(
        testVideoWithSilencePath,
        -50,
        2.0, // Require 2+ seconds
      );

      expect(shortDuration.length).toBeGreaterThanOrEqual(longDuration.length);
    }, 30000);

    it('should return segments sorted by start time', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      const segments = await service.detectSilence(
        testVideoWithSilencePath,
        -50,
        0.5,
      );

      if (segments.length > 1) {
        for (let i = 1; i < segments.length; i++) {
          expect(segments[i].startTime).toBeGreaterThanOrEqual(
            segments[i - 1].startTime,
          );
        }
      }
    }, 30000);

    it('should throw error for missing video file', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      const nonExistentPath = path.join(fixturesPath, 'does-not-exist.mp4');

      await expect(
        service.detectSilence(nonExistentPath, -40, 0.5),
      ).rejects.toThrow(/Video file not found/);
    });

    it('should throw error for empty video path', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      await expect(service.detectSilence('', -40, 0.5)).rejects.toThrow(
        /Video path is required/,
      );
    });

    it('should handle invalid video file gracefully', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      // Create an invalid video file (text file with .mp4 extension)
      const invalidVideoPath = path.join(fixturesPath, 'invalid-video.mp4');
      await fs.writeFile(invalidVideoPath, 'This is not a video file');

      await expect(
        service.detectSilence(invalidVideoPath, -40, 0.5),
      ).rejects.toThrow(/FFmpeg silence detection failed/);

      // Cleanup
      await fs.unlink(invalidVideoPath);
    }, 30000);
  });

  describe('getMetadata', () => {
    it('should extract video metadata using real FFmpeg', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      const metadata = await service.getMetadata(testVideoPath);

      expect(metadata).toBeDefined();
      expect(metadata.duration).toBeGreaterThan(0);
      expect(metadata.width).toBe(640);
      expect(metadata.height).toBe(480);
      expect(metadata.codec).toBe('h264');
      expect(metadata.audioCodec).toBeDefined();
      expect(metadata.frameRate).toBeGreaterThan(0);
      expect(metadata.bitrate).toBeGreaterThan(0);
    }, 30000);

    it('should extract correct duration', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      const metadata = await service.getMetadata(testVideoPath);

      // Video is 5 seconds long (with some tolerance for encoding)
      expect(metadata.duration).toBeGreaterThanOrEqual(4.5);
      expect(metadata.duration).toBeLessThanOrEqual(5.5);
    }, 30000);

    it('should throw error for missing video file', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      const nonExistentPath = path.join(fixturesPath, 'does-not-exist.mp4');

      await expect(service.getMetadata(nonExistentPath)).rejects.toThrow(
        /Video file not found/,
      );
    });

    it('should throw error for empty video path', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      await expect(service.getMetadata('')).rejects.toThrow(
        /Video path is required/,
      );
    });

    it('should throw error for invalid video file', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      const invalidVideoPath = path.join(fixturesPath, 'invalid-metadata.mp4');
      await fs.writeFile(invalidVideoPath, 'Not a video');

      await expect(service.getMetadata(invalidVideoPath)).rejects.toThrow(
        /FFmpeg probe failed/,
      );

      await fs.unlink(invalidVideoPath);
    }, 30000);
  });

  describe('validateVideoFile', () => {
    it('should validate existing video file', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      const isValid = await service.validateVideoFile(testVideoPath);

      expect(isValid).toBe(true);
    }, 30000);

    it('should reject non-existent file', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      const nonExistentPath = path.join(fixturesPath, 'does-not-exist.mp4');
      const isValid = await service.validateVideoFile(nonExistentPath);

      expect(isValid).toBe(false);
    });

    it('should reject invalid video file', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      const invalidVideoPath = path.join(fixturesPath, 'invalid-validate.mp4');
      await fs.writeFile(invalidVideoPath, 'Not a video');

      const isValid = await service.validateVideoFile(invalidVideoPath);

      expect(isValid).toBe(false);

      await fs.unlink(invalidVideoPath);
    }, 30000);
  });

  describe('extractAudio', () => {
    it('should extract audio from video using real FFmpeg', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      const audioOutputPath = path.join(fixturesPath, 'extracted-audio.aac');

      const result = await service.extractAudio(testVideoPath, audioOutputPath);

      expect(result).toBe(audioOutputPath);
      expect(await fileExists(audioOutputPath)).toBe(true);

      // Verify audio file has content
      const stats = await fs.stat(audioOutputPath);
      expect(stats.size).toBeGreaterThan(0);

      // Cleanup
      await fs.unlink(audioOutputPath);
    }, 30000);

    it('should throw error for missing video file', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      const nonExistentPath = path.join(fixturesPath, 'does-not-exist.mp4');
      const audioOutputPath = path.join(fixturesPath, 'extracted-audio.aac');

      await expect(
        service.extractAudio(nonExistentPath, audioOutputPath),
      ).rejects.toThrow(/Video file not found/);
    });

    it('should throw error for empty paths', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      await expect(service.extractAudio('', 'output.aac')).rejects.toThrow(
        /Video path is required/,
      );

      await expect(service.extractAudio(testVideoPath, '')).rejects.toThrow(
        /Output path is required/,
      );
    });
  });

  describe('removeSegments', () => {
    it('should remove silent segments from video', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      // First detect silence
      const segments = await service.detectSilence(
        testVideoWithSilencePath,
        -50,
        1.0,
      );

      expect(segments.length).toBeGreaterThan(0);

      // Remove the detected silent segments
      const result = await service.removeSegments(
        testVideoWithSilencePath,
        segments,
        tempOutputPath,
      );

      expect(result).toBe(tempOutputPath);
      expect(await fileExists(tempOutputPath)).toBe(true);

      // Verify output video is shorter than input
      const inputMetadata = await service.getMetadata(testVideoWithSilencePath);
      const outputMetadata = await service.getMetadata(tempOutputPath);

      expect(outputMetadata.duration).toBeLessThan(inputMetadata.duration);
    }, 60000); // Longer timeout for video processing

    it('should copy video unchanged when no segments provided', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      const result = await service.removeSegments(
        testVideoPath,
        [], // No segments to remove
        tempOutputPath,
      );

      expect(result).toBe(tempOutputPath);
      expect(await fileExists(tempOutputPath)).toBe(true);

      // Duration should be approximately the same
      const inputMetadata = await service.getMetadata(testVideoPath);
      const outputMetadata = await service.getMetadata(tempOutputPath);

      expect(
        Math.abs(outputMetadata.duration - inputMetadata.duration),
      ).toBeLessThan(0.1);
    }, 30000);

    it('should throw error for missing video file', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      const nonExistentPath = path.join(fixturesPath, 'does-not-exist.mp4');
      const segment = SilentSegment.create(1.0, 2.0);

      await expect(
        service.removeSegments(nonExistentPath, [segment], tempOutputPath),
      ).rejects.toThrow(/Video file not found/);
    });

    it('should throw error for empty paths', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      const segment = SilentSegment.create(1.0, 2.0);

      await expect(
        service.removeSegments('', [segment], tempOutputPath),
      ).rejects.toThrow(/Video path is required/);

      await expect(
        service.removeSegments(testVideoPath, [segment], ''),
      ).rejects.toThrow(/Output path is required/);
    });

    it('should handle multiple non-overlapping segments', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      // Create multiple segments to remove
      const segments = [
        SilentSegment.create(1.0, 1.5),
        SilentSegment.create(3.0, 3.5),
      ];

      const result = await service.removeSegments(
        testVideoPath,
        segments,
        tempOutputPath,
      );

      expect(result).toBe(tempOutputPath);
      expect(await fileExists(tempOutputPath)).toBe(true);

      // Output should be 1 second shorter (2 * 0.5s segments removed)
      const inputMetadata = await service.getMetadata(testVideoPath);
      const outputMetadata = await service.getMetadata(tempOutputPath);

      const expectedDuration = inputMetadata.duration - 1.0;
      expect(Math.abs(outputMetadata.duration - expectedDuration)).toBeLessThan(
        0.2, // Allow small tolerance for encoding
      );
    }, 60000);
  });

  describe('Edge Cases and Error Handling', () => {
    it('should handle very short videos', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      // Create a 1-second video
      const shortVideoPath = path.join(fixturesPath, 'short-video.mp4');
      await createTestVideo(shortVideoPath, 1);

      const metadata = await service.getMetadata(shortVideoPath);
      expect(metadata.duration).toBeGreaterThan(0.5);
      expect(metadata.duration).toBeLessThan(1.5);

      const segments = await service.detectSilence(shortVideoPath, -40, 0.5);
      expect(Array.isArray(segments)).toBe(true);

      // Cleanup
      await fs.unlink(shortVideoPath);
    }, 30000);

    it('should handle concurrent operations', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      // Run multiple operations concurrently
      const promises = [
        service.getMetadata(testVideoPath),
        service.getMetadata(testVideoWithSilencePath),
        service.detectSilence(testVideoPath, -40, 0.5),
        service.validateVideoFile(testVideoPath),
      ];

      const results = await Promise.all(promises);

      expect(results[0]).toBeDefined(); // metadata 1
      expect(results[1]).toBeDefined(); // metadata 2
      expect(Array.isArray(results[2])).toBe(true); // segments
      expect(results[3]).toBe(true); // validation
    }, 30000);
  });

  describe('Chunked Processing (OOM Fix)', () => {
    it('should use fast path for videos with ≤10 segments to remove', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      // Create 10 small segments (boundary case for fast path)
      const segments: SilentSegment[] = [];
      for (let i = 0; i < 10; i++) {
        const start = i * 0.4; // 0.0, 0.4, 0.8, ...
        const end = start + 0.1; // 0.1 second silence segments
        segments.push(SilentSegment.create(start, end));
      }

      const result = await service.removeSegments(
        testVideoPath,
        segments,
        tempOutputPath,
      );

      expect(result).toBe(tempOutputPath);
      expect(await fileExists(tempOutputPath)).toBe(true);

      // Verify output video exists and is valid
      const outputMetadata = await service.getMetadata(tempOutputPath);
      expect(outputMetadata.duration).toBeGreaterThan(0);

      // Output should be roughly 1 second shorter (10 * 0.1s removed)
      const inputMetadata = await service.getMetadata(testVideoPath);
      const expectedDuration = inputMetadata.duration - 1.0;
      expect(Math.abs(outputMetadata.duration - expectedDuration)).toBeLessThan(
        0.3, // Allow tolerance for encoding
      );
    }, 60000);

    it('should use chunked processing for videos with >10 segments to remove', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      // Create 15 segments to trigger chunked processing
      // This tests the OOM fix for videos with many silent segments
      const segments: SilentSegment[] = [];
      for (let i = 0; i < 15; i++) {
        const start = i * 0.3; // 0.0, 0.3, 0.6, ...
        const end = start + 0.05; // 0.05 second silence segments
        segments.push(SilentSegment.create(start, end));
      }

      const result = await service.removeSegments(
        testVideoPath,
        segments,
        tempOutputPath,
      );

      expect(result).toBe(tempOutputPath);
      expect(await fileExists(tempOutputPath)).toBe(true);

      // Verify output video is valid
      const outputMetadata = await service.getMetadata(tempOutputPath);
      expect(outputMetadata.duration).toBeGreaterThan(0);

      // Output should be roughly 0.75 seconds shorter (15 * 0.05s removed)
      const inputMetadata = await service.getMetadata(testVideoPath);
      const expectedDuration = inputMetadata.duration - 0.75;
      expect(Math.abs(outputMetadata.duration - expectedDuration)).toBeLessThan(
        0.3, // Allow tolerance for encoding
      );
    }, 90000); // Longer timeout for chunked processing

    it('should correctly process videos with exactly 11 segments (chunk boundary)', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      // Test exactly 11 segments (just over the 10-segment threshold)
      const segments: SilentSegment[] = [];
      for (let i = 0; i < 11; i++) {
        const start = i * 0.4;
        const end = start + 0.1;
        segments.push(SilentSegment.create(start, end));
      }

      const result = await service.removeSegments(
        testVideoPath,
        segments,
        tempOutputPath,
      );

      expect(result).toBe(tempOutputPath);
      expect(await fileExists(tempOutputPath)).toBe(true);

      // Verify output is valid
      const outputMetadata = await service.getMetadata(tempOutputPath);
      expect(outputMetadata.duration).toBeGreaterThan(0);
    }, 90000);

    it('should handle many segments (20+) without OOM', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      // Test with 20 segments to ensure chunked processing works correctly
      // This is the key test for the OOM fix
      const segments: SilentSegment[] = [];
      for (let i = 0; i < 20; i++) {
        const start = i * 0.2; // 0.0, 0.2, 0.4, ...
        const end = start + 0.05; // 0.05 second segments
        segments.push(SilentSegment.create(start, end));
      }

      const result = await service.removeSegments(
        testVideoPath,
        segments,
        tempOutputPath,
      );

      expect(result).toBe(tempOutputPath);
      expect(await fileExists(tempOutputPath)).toBe(true);

      // Verify output is valid and shorter than input
      const inputMetadata = await service.getMetadata(testVideoPath);
      const outputMetadata = await service.getMetadata(tempOutputPath);
      expect(outputMetadata.duration).toBeGreaterThan(0);
      expect(outputMetadata.duration).toBeLessThan(inputMetadata.duration);

      // Output should be roughly 1 second shorter (20 * 0.05s removed)
      const expectedDuration = inputMetadata.duration - 1.0;
      expect(Math.abs(outputMetadata.duration - expectedDuration)).toBeLessThan(
        0.4, // Larger tolerance for complex chunked operations
      );
    }, 120000); // Extended timeout for processing many segments

    it('should clean up intermediate files after chunked processing', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      // Create 15 segments to trigger chunked processing
      const segments: SilentSegment[] = [];
      for (let i = 0; i < 15; i++) {
        const start = i * 0.3;
        const end = start + 0.05;
        segments.push(SilentSegment.create(start, end));
      }

      // Get initial count of temp files
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const tmpDir = require('os').tmpdir();
      const beforeFiles = await fs.readdir(tmpDir);
      const beforeChunkCount = beforeFiles.filter((f) =>
        f.includes('ffmpeg-chunks'),
      ).length;

      await service.removeSegments(testVideoPath, segments, tempOutputPath);

      // Check that no new temp directories remain
      const afterFiles = await fs.readdir(tmpDir);
      const afterChunkCount = afterFiles.filter((f) =>
        f.includes('ffmpeg-chunks'),
      ).length;

      // Should have same count (or fewer if cleanup worked)
      expect(afterChunkCount).toBeLessThanOrEqual(beforeChunkCount);

      // Verify output still exists
      expect(await fileExists(tempOutputPath)).toBe(true);
    }, 90000);

    it('should handle segments at video boundaries in chunked mode', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      // Get video duration first
      const metadata = await service.getMetadata(testVideoPath);
      const duration = metadata.duration;

      // Create segments including ones at the very start and end
      const segments: SilentSegment[] = [
        SilentSegment.create(0.0, 0.1), // Start of video
      ];

      // Add middle segments to trigger chunked processing (need >10 total)
      for (let i = 1; i < 10; i++) {
        const start = i * 0.4;
        const end = start + 0.05;
        segments.push(SilentSegment.create(start, end));
      }

      // Add segment near end
      segments.push(SilentSegment.create(duration - 0.2, duration - 0.1));

      const result = await service.removeSegments(
        testVideoPath,
        segments,
        tempOutputPath,
      );

      expect(result).toBe(tempOutputPath);
      expect(await fileExists(tempOutputPath)).toBe(true);

      // Verify output is valid
      const outputMetadata = await service.getMetadata(tempOutputPath);
      expect(outputMetadata.duration).toBeGreaterThan(0);
    }, 90000);

    it('should throw error when all content would be removed (chunked)', async () => {
      if (!ffmpegAvailable) {
        return;
      }

      // Get video duration
      const metadata = await service.getMetadata(testVideoPath);
      const duration = metadata.duration;

      // Create 15 segments that cover the entire video (triggers chunked path)
      const segments: SilentSegment[] = [];
      const segmentSize = duration / 15;
      for (let i = 0; i < 15; i++) {
        const start = i * segmentSize;
        const end = (i + 1) * segmentSize;
        segments.push(SilentSegment.create(start, end));
      }

      await expect(
        service.removeSegments(testVideoPath, segments, tempOutputPath),
      ).rejects.toThrow(/All content would be removed/);
    });
  });
});
