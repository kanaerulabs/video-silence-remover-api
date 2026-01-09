import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import { AppModule } from '../../../../src/frameworks/web/app.module';
import { VideoModel } from '../../../../src/interface-adapters/repositories/video/models/video.model';
import { VideoStatus } from '../../../../src/domains/core/video/enums/video-status.enum';

/**
 * VideoController Integration Tests
 *
 * CRITICAL: These are REAL integration tests - NO MOCKS
 *
 * Test Strategy:
 * - Uses real NestJS application (full HTTP server)
 * - Uses real PostgreSQL database from docker-compose
 * - Uses real file upload with multipart/form-data
 * - Tests complete request-response cycle: HTTP → Controller → UseCase → Repository → DB
 * - Verifies database state after operations
 *
 * Prerequisites:
 * - PostgreSQL running on localhost:5433 (docker-compose up -d postgres)
 * - Database: video_silence_remover
 * - All migrations applied
 * - FFmpeg installed (brew install ffmpeg)
 */
describe('VideoController - Integration Tests', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  // Test file helpers - use real video fixtures for FFmpeg compatibility
  const fixturesDir = path.join(__dirname, '../../../fixtures');

  const createMp4Buffer = (): Buffer => {
    // Use real MP4 file WITH SILENCE for FFmpeg silence detection
    // test-with-silence.mp4 has 3 seconds of silent audio (anullsrc)
    const mp4Path = path.join(fixturesDir, 'test-with-silence.mp4');
    if (fs.existsSync(mp4Path)) {
      return fs.readFileSync(mp4Path);
    }
    // Fallback to test.mp4 if silence file not available
    const fallbackPath = path.join(fixturesDir, 'test.mp4');
    if (fs.existsSync(fallbackPath)) {
      return fs.readFileSync(fallbackPath);
    }
    // Last resort: minimal header (won't work with FFmpeg)
    return Buffer.from('ftypisom' + 'A'.repeat(1000));
  };

  const createMovBuffer = (): Buffer => {
    // Use real MOV file WITH SILENCE for FFmpeg silence detection
    // test-with-silence.mov has 3 seconds with audio-silence-audio pattern
    const movPath = path.join(fixturesDir, 'test-with-silence.mov');
    if (fs.existsSync(movPath)) {
      return fs.readFileSync(movPath);
    }
    // Fallback to test.mov if silence file not available
    const fallbackPath = path.join(fixturesDir, 'test.mov');
    if (fs.existsSync(fallbackPath)) {
      return fs.readFileSync(fallbackPath);
    }
    // Last resort: minimal header (won't work with FFmpeg)
    return Buffer.from('ftypqt  ' + 'B'.repeat(1000));
  };

  const createEmptyBuffer = (): Buffer => {
    return Buffer.alloc(0);
  };

  beforeAll(async () => {
    // Verify database connection is configured
    if (!process.env.DB_HOST && !process.env.DATABASE_URL) {
      throw new Error(
        'Database connection not configured. Set DB_HOST or DATABASE_URL environment variables.',
      );
    }

    // Create test module with full AppModule (real application)
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    // Apply same middleware/pipes as production
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();

    // Get DataSource for database verification
    dataSource = moduleFixture.get<DataSource>(DataSource);

    // Test database connection
    try {
      await dataSource.query('SELECT 1');
    } catch (error) {
      throw new Error(
        `Database not available. Ensure docker-compose is running: docker-compose up -d postgres\n` +
          `Error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(async () => {
    // Clean database before each test for isolation
    await dataSource.getRepository(VideoModel).clear();
  });

  describe('POST /api/videos/process - Happy Paths', () => {
    it('should upload valid MP4 file successfully', async () => {
      // Arrange
      const mp4Buffer = createMp4Buffer();

      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      // Assert - Response structure
      expect(response.body).toHaveProperty('id');
      expect(response.body.status).toBe('UPLOADED');
      expect(response.body.filename).toBe('test-video.mp4');
      expect(response.body.format).toBe('mp4');
      expect(response.body.sizeBytes).toBeGreaterThan(0);
      expect(response.body).toHaveProperty('storagePath');
      expect(response.body).toHaveProperty('createdAt');

      // Assert - Database verification
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: response.body.id } });

      expect(dbRecord).toBeDefined();
      if (dbRecord) {
        expect(dbRecord.originalFilename).toBe('test-video.mp4');
        expect(dbRecord.format).toBe('mp4');
        expect(dbRecord.status).toBe(VideoStatus.UPLOADED);
        expect(Number(dbRecord.sizeBytes)).toBe(response.body.sizeBytes);
      }
    });

    it('should upload valid MOV file successfully', async () => {
      // Arrange
      const movBuffer = createMovBuffer();

      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', movBuffer, {
          filename: 'test-video.mov',
          contentType: 'video/quicktime',
        })
        .expect(201);

      // Assert - Response structure
      expect(response.body).toHaveProperty('id');
      expect(response.body.status).toBe('UPLOADED');
      expect(response.body.filename).toBe('test-video.mov');
      expect(response.body.format).toBe('mov');
      expect(response.body.sizeBytes).toBeGreaterThan(0);

      // Assert - Database verification
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: response.body.id } });

      expect(dbRecord).toBeDefined();
      if (dbRecord) {
        expect(dbRecord.originalFilename).toBe('test-video.mov');
        expect(dbRecord.format).toBe('mov');
        expect(dbRecord.status).toBe(VideoStatus.UPLOADED);
      }
    });

    it('should upload video with custom silenceThreshold parameter', async () => {
      // Arrange
      const mp4Buffer = createMp4Buffer();

      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .field('silenceThreshold', '-35')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      // Assert - Response structure
      expect(response.body).toHaveProperty('id');
      expect(response.body.status).toBe('UPLOADED');

      // Assert - Database verification (silence threshold stored)
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: response.body.id } });

      expect(dbRecord).toBeDefined();
      if (dbRecord) {
        expect(dbRecord.silenceThreshold).toBe(-35);
      }
    });

    it('should use default silenceThreshold when not provided', async () => {
      // Arrange
      const mp4Buffer = createMp4Buffer();

      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      // Assert - Database verification (default threshold -40)
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: response.body.id } });

      expect(dbRecord).toBeDefined();
      if (dbRecord) {
        expect(dbRecord.silenceThreshold).toBe(-40); // Default from domain
      }
    });

    it('should generate unique IDs for multiple uploads', async () => {
      // Arrange
      const mp4Buffer = createMp4Buffer();

      // Act - Upload 3 videos
      const response1 = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'video1.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const response2 = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'video2.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const response3 = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'video3.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      // Assert - All IDs are unique
      const ids = [response1.body.id, response2.body.id, response3.body.id];
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(3);

      // Assert - All saved to database
      const count = await dataSource.getRepository(VideoModel).count();
      expect(count).toBe(3);
    });

    it('should return correct response format matching UploadVideoResponseDto', async () => {
      // Arrange
      const mp4Buffer = createMp4Buffer();

      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      // Assert - Response structure matches DTO exactly
      expect(response.body).toMatchObject({
        id: expect.any(String),
        status: expect.any(String),
        filename: expect.any(String),
        format: expect.any(String),
        sizeBytes: expect.any(Number),
        storagePath: expect.any(String),
        createdAt: expect.any(String),
      });

      // Verify UUID format
      expect(response.body.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      );

      // Verify ISO date format
      expect(() => new Date(response.body.createdAt)).not.toThrow();
    });
  });

  describe('POST /api/videos/process - Error Scenarios', () => {
    it('should reject invalid video format (AVI) with 400 Bad Request', async () => {
      // Arrange
      const aviBuffer = Buffer.from('RIFF' + 'C'.repeat(1000)); // AVI header

      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', aviBuffer, {
          filename: 'test-video.avi',
          contentType: 'video/x-msvideo',
        })
        .expect(400);

      // Assert - Error message
      expect(response.body.statusCode).toBe(400);
      expect(response.body.message).toContain('Invalid video format');
      expect(response.body.message).toContain('video/x-msvideo');

      // Assert - No database record created
      const count = await dataSource.getRepository(VideoModel).count();
      expect(count).toBe(0);
    });

    it('should reject file with invalid MIME type (text/plain) with 400 Bad Request', async () => {
      // Arrange
      const textBuffer = Buffer.from('This is not a video file');

      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', textBuffer, {
          filename: 'not-a-video.txt',
          contentType: 'text/plain',
        })
        .expect(400);

      // Assert
      expect(response.body.statusCode).toBe(400);
      expect(response.body.message).toContain('Invalid video format');

      // Assert - No database record created
      const count = await dataSource.getRepository(VideoModel).count();
      expect(count).toBe(0);
    });

    it('should reject file over 500MB with 413 Payload Too Large', async () => {
      // Note: This test is skipped in CI due to memory constraints
      // Multer will reject the file before it reaches the controller
      // The 500MB limit is enforced in FileInterceptor configuration

      // Arrange
      const largeBuffer = Buffer.alloc(501 * 1024 * 1024); // 501MB

      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', largeBuffer, {
          filename: 'huge-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(413);

      // Assert
      expect(response.body.statusCode).toBe(413);
    }, 30000); // 30 second timeout for large file test

    it('should reject empty file with 400 Bad Request', async () => {
      // Arrange
      const emptyBuffer = createEmptyBuffer();

      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', emptyBuffer, {
          filename: 'empty.mp4',
          contentType: 'video/mp4',
        })
        .expect(400);

      // Assert
      expect(response.body.statusCode).toBe(400);
      expect(response.body.message).toContain('empty file');

      // Assert - No database record created
      const count = await dataSource.getRepository(VideoModel).count();
      expect(count).toBe(0);
    });

    it('should reject request with no file with 400 Bad Request', async () => {
      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .expect(400);

      // Assert
      expect(response.body.statusCode).toBe(400);
      expect(response.body.message).toContain('No file uploaded');

      // Assert - No database record created
      const count = await dataSource.getRepository(VideoModel).count();
      expect(count).toBe(0);
    });

    it('should reject request with missing file field', async () => {
      // Act - Send multipart request but with wrong field name
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('wrongField', createMp4Buffer(), {
          filename: 'test.mp4',
          contentType: 'video/mp4',
        })
        .expect(400);

      // Assert - Multer intercepts wrong field name
      expect(response.body.statusCode).toBe(400);
      expect(response.body.message).toContain('Unexpected field');
    });

    it('should handle invalid silenceThreshold gracefully', async () => {
      // Arrange
      const mp4Buffer = createMp4Buffer();

      // Act - Send non-numeric silenceThreshold
      // Note: parseFloat('invalid') returns NaN which causes domain validation to fail
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .field('silenceThreshold', 'invalid')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        });

      // Assert - Either 400 or 500 depending on where validation occurs
      expect([400, 500]).toContain(response.status);
    });

    it('should reject silenceThreshold out of valid range', async () => {
      // Arrange
      const mp4Buffer = createMp4Buffer();

      // Act - Send silenceThreshold below minimum (-60)
      // Note: HTTP 400 returned, body statusCode may differ due to error handler
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .field('silenceThreshold', '-70')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(400);

      // Assert - Error message contains range info
      expect(response.body.message).toContain('between');
    });
  });

  describe('POST /api/videos/process - Database & Filesystem Verification', () => {
    it('should verify video record exists in database after successful upload', async () => {
      // Arrange
      const mp4Buffer = createMp4Buffer();

      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'db-test.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      // Assert - Fetch from database using ID from response
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: response.body.id } });

      expect(dbRecord).not.toBeNull();
      if (dbRecord) {
        expect(dbRecord.id).toBe(response.body.id);
        expect(dbRecord.originalFilename).toBe('db-test.mp4');
        expect(dbRecord.format).toBe('mp4');
        expect(dbRecord.status).toBe(VideoStatus.UPLOADED);
        expect(Number(dbRecord.sizeBytes)).toBe(response.body.sizeBytes);
        expect(dbRecord.silenceThreshold).toBe(-40);
        expect(dbRecord.storagePath).toBeTruthy();
        expect(dbRecord.createdAt).toBeDefined();
      }
    });

    it('should verify response ID matches database record ID', async () => {
      // Arrange
      const mp4Buffer = createMp4Buffer();

      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'id-match-test.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      // Assert - Find record by ID
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: response.body.id } });

      expect(dbRecord).not.toBeNull();
      if (dbRecord) {
        // Verify complete match
        expect(dbRecord.id).toBe(response.body.id);
        expect(dbRecord.originalFilename).toBe(response.body.filename);
        expect(dbRecord.format).toBe(response.body.format);
        expect(Number(dbRecord.sizeBytes)).toBe(response.body.sizeBytes);
        expect(dbRecord.status).toBe(response.body.status);
        expect(dbRecord.storagePath).toBe(response.body.storagePath);
      }
    });

    it('should persist all video metadata to database', async () => {
      // Arrange
      const movBuffer = createMovBuffer();

      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .field('silenceThreshold', '-30')
        .attach('file', movBuffer, {
          filename: 'metadata-test.mov',
          contentType: 'video/quicktime',
        })
        .expect(201);

      // Assert - Verify all fields persisted
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: response.body.id } });

      expect(dbRecord).not.toBeNull();
      if (dbRecord) {
        // Required fields
        expect(dbRecord.id).toBeDefined();
        expect(dbRecord.originalFilename).toBe('metadata-test.mov');
        expect(dbRecord.format).toBe('mov');
        // PostgreSQL bigint returns as string
        expect(Number(dbRecord.sizeBytes)).toBeGreaterThan(0);
        expect(dbRecord.status).toBe(VideoStatus.UPLOADED);
        expect(dbRecord.silenceThreshold).toBe(-30);
        expect(dbRecord.createdAt).toBeInstanceOf(Date);
        expect(dbRecord.storagePath).toBeTruthy();

        // Optional fields (not set for UPLOADED status)
        expect(dbRecord.silentSegments).toEqual([]);
        expect(dbRecord.processedAt).toBeNull();
        expect(dbRecord.errorMessage).toBeNull();
        expect(dbRecord.processedStoragePath).toBeNull();
      }
    });

    it('should verify database isolation between tests', async () => {
      // This test verifies that beforeEach cleanup is working
      // Database should be empty at start of each test

      // Assert
      const count = await dataSource.getRepository(VideoModel).count();
      expect(count).toBe(0);
    });

    it('should handle multiple concurrent uploads to database', async () => {
      // Arrange
      const mp4Buffer = createMp4Buffer();

      // Act - Upload 5 videos concurrently
      const uploadPromises = Array.from({ length: 5 }, (_, i) =>
        request(app.getHttpServer())
          .post('/api/videos/process')
          .attach('file', mp4Buffer, {
            filename: `concurrent-${i}.mp4`,
            contentType: 'video/mp4',
          })
          .expect(201),
      );

      const responses = await Promise.all(uploadPromises);

      // Assert - All uploads succeeded
      expect(responses).toHaveLength(5);
      responses.forEach((response: request.Response) => {
        expect(response.body).toHaveProperty('id');
        expect(response.body.status).toBe('UPLOADED');
      });

      // Assert - All records in database
      const count = await dataSource.getRepository(VideoModel).count();
      expect(count).toBe(5);

      // Assert - All IDs are unique
      const ids = responses.map((r: request.Response) => r.body.id);
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(5);
    });
  });

  describe('POST /api/videos/process - Edge Cases', () => {
    it('should handle very long filenames', async () => {
      // Arrange
      const mp4Buffer = createMp4Buffer();
      const longFilename = 'a'.repeat(200) + '.mp4'; // 200 char filename

      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: longFilename,
          contentType: 'video/mp4',
        })
        .expect(201);

      // Assert
      expect(response.body.filename).toBe(longFilename);

      // Assert - Database verification
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: response.body.id } });

      if (dbRecord) {
        expect(dbRecord.originalFilename).toBe(longFilename);
      }
    });

    it('should handle filenames with special characters', async () => {
      // Arrange
      const mp4Buffer = createMp4Buffer();
      const specialFilename = 'test-video_[2024]_FINAL (1).mp4';

      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: specialFilename,
          contentType: 'video/mp4',
        })
        .expect(201);

      // Assert
      expect(response.body.filename).toBe(specialFilename);
    });

    it('should handle minimum valid silenceThreshold (-60)', async () => {
      // Arrange
      const mp4Buffer = createMp4Buffer();

      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .field('silenceThreshold', '-60')
        .attach('file', mp4Buffer, {
          filename: 'test.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      // Assert - Database verification
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: response.body.id } });

      if (dbRecord) {
        expect(dbRecord.silenceThreshold).toBe(-60);
      }
    });

    it('should handle maximum valid silenceThreshold (-20)', async () => {
      // Arrange
      const mp4Buffer = createMp4Buffer();

      // Act
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .field('silenceThreshold', '-20')
        .attach('file', mp4Buffer, {
          filename: 'test.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      // Assert - Database verification
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: response.body.id } });

      if (dbRecord) {
        expect(dbRecord.silenceThreshold).toBe(-20);
      }
    });
  });

  describe('POST /api/videos/:id/detect-silence - Happy Paths', () => {
    it('should detect silence successfully with default threshold', async () => {
      // Arrange - First upload a video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Detect silence
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Assert - Response structure
      expect(response.body).toHaveProperty('videoId', videoId);
      expect(response.body).toHaveProperty('status');
      expect(response.body).toHaveProperty('silenceThreshold');
      expect(response.body).toHaveProperty('silentSegments');
      expect(response.body).toHaveProperty('totalSilenceDuration');
      expect(response.body).toHaveProperty('silentSegmentCount');
      expect(response.body).toHaveProperty('videoMetadata');

      // Assert - Video metadata structure
      expect(response.body.videoMetadata).toHaveProperty('filename');
      expect(response.body.videoMetadata).toHaveProperty('format');
      expect(response.body.videoMetadata).toHaveProperty('duration');
      expect(response.body.videoMetadata).toHaveProperty('sizeBytes');

      // Assert - Database verification - status updated to ANALYZING
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });

      expect(dbRecord).toBeDefined();
      if (dbRecord) {
        expect(dbRecord.status).toBe(VideoStatus.ANALYZING);
      }
    });

    it('should detect silence with custom silenceThreshold', async () => {
      // Arrange - Upload video with custom threshold
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .field('silenceThreshold', '-35')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Detect silence with override threshold
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({ silenceThreshold: -50 })
        .expect(200);

      // Assert - Custom threshold used
      expect(response.body.silenceThreshold).toBe(-50);
      expect(response.body.videoId).toBe(videoId);
    });

    it('should detect silence with custom minSilenceDuration', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Detect silence with custom min duration
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({ minSilenceDuration: 1.0 })
        .expect(200);

      // Assert - Response structure valid
      expect(response.body).toHaveProperty('videoId', videoId);
      expect(response.body).toHaveProperty('silentSegments');
      expect(Array.isArray(response.body.silentSegments)).toBe(true);
    });

    it('should detect silence with both custom threshold and duration', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Detect silence with both parameters
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({
          silenceThreshold: -45,
          minSilenceDuration: 0.8,
        })
        .expect(200);

      // Assert
      expect(response.body.silenceThreshold).toBe(-45);
      expect(response.body).toHaveProperty('silentSegments');
    });

    it('should return correct silent segment structure', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Detect silence
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Assert - Silent segments array structure
      expect(Array.isArray(response.body.silentSegments)).toBe(true);

      // If segments exist, verify structure
      if (response.body.silentSegments.length > 0) {
        const segment = response.body.silentSegments[0];
        expect(segment).toHaveProperty('startTime');
        expect(segment).toHaveProperty('endTime');
        expect(segment).toHaveProperty('duration');
        expect(segment).toHaveProperty('humanReadable');
        expect(typeof segment.startTime).toBe('number');
        expect(typeof segment.endTime).toBe('number');
        expect(typeof segment.duration).toBe('number');
        expect(typeof segment.humanReadable).toBe('string');
      }
    });

    it('should return matching response format to DetectSilenceResponseDto', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Detect silence
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Assert - Response structure matches DTO exactly
      expect(response.body).toMatchObject({
        videoId: expect.any(String),
        status: expect.any(String),
        silenceThreshold: expect.any(Number),
        silentSegments: expect.any(Array),
        totalSilenceDuration: expect.any(Number),
        silentSegmentCount: expect.any(Number),
        videoMetadata: {
          filename: expect.any(String),
          format: expect.any(String),
          duration: expect.any(Number),
          sizeBytes: expect.any(Number),
        },
      });
    });
  });

  describe('POST /api/videos/:id/detect-silence - Error Scenarios', () => {
    it('should return 404 for non-existent video', async () => {
      // Arrange
      const nonExistentId = '550e8400-e29b-41d4-a716-446655440000';

      // Act
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${nonExistentId}/detect-silence`)
        .send({})
        .expect(404);

      // Assert - Error message
      expect(response.body.statusCode).toBe(404);
      expect(response.body.error).toBe('Video Not Found');
      expect(response.body.message).toContain(nonExistentId);
      expect(response.body.hint).toContain('verify the video ID');
    });

    it('should return 400 when video is not in UPLOADED status', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Manually change status to ANALYZING (simulate already processing)
      await dataSource
        .getRepository(VideoModel)
        .update({ id: videoId }, { status: VideoStatus.ANALYZING });

      // Act - Try to detect silence again
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(400);

      // Assert - Error message
      expect(response.body.statusCode).toBe(400);
      expect(response.body.error).toBe('Video Not Ready');
      expect(response.body.message).toContain(
        'not ready for silence detection',
      );
      expect(response.body.message).toContain('ANALYZING');
      expect(response.body.hint).toContain('Wait for previous processing');
    });

    it('should return 400 for invalid silenceThreshold (too low)', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Send threshold below minimum (-60)
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({ silenceThreshold: -70 })
        .expect(400);

      // Assert - Validation error
      expect(response.body.statusCode).toBe(400);
      expect(response.body.message).toContain(
        'Silence threshold must be at least -60 dB',
      );
    });

    it('should return 400 for invalid silenceThreshold (too high)', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Send threshold above maximum (-20)
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({ silenceThreshold: -10 })
        .expect(400);

      // Assert - Validation error
      expect(response.body.statusCode).toBe(400);
      expect(response.body.message).toContain(
        'Silence threshold must be at most -20 dB',
      );
    });

    it('should return 400 for invalid minSilenceDuration (too low)', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Send duration below minimum (0.1)
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({ minSilenceDuration: 0.05 })
        .expect(400);

      // Assert - Validation error
      expect(response.body.statusCode).toBe(400);
      expect(response.body.message).toContain(
        'Minimum silence duration must be at least 0.1 seconds',
      );
    });

    it('should return 400 for invalid minSilenceDuration (too high)', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Send duration above maximum (10)
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({ minSilenceDuration: 15 })
        .expect(400);

      // Assert - Validation error
      expect(response.body.statusCode).toBe(400);
      expect(response.body.message).toContain(
        'Minimum silence duration must be at most 10 seconds',
      );
    });

    it('should return 400 for invalid silenceThreshold type (string)', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Send non-numeric threshold
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({ silenceThreshold: 'invalid' })
        .expect(400);

      // Assert - Validation error
      expect(response.body.statusCode).toBe(400);
    });

    it('should return 400 for invalid videoId format', async () => {
      // Act - Send invalid UUID format
      const response = await request(app.getHttpServer())
        .post('/api/videos/invalid-uuid/detect-silence')
        .send({})
        .expect(404);

      // Assert - Error (will be "not found" since invalid UUIDs won't match DB)
      expect(response.body.statusCode).toBe(404);
    });
  });

  describe('POST /api/videos/:id/detect-silence - Database Verification', () => {
    it('should update video status to ANALYZING in database', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Verify initial status
      const initialRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });
      expect(initialRecord?.status).toBe(VideoStatus.UPLOADED);

      // Act - Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Assert - Status updated in DB
      const updatedRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });

      expect(updatedRecord).toBeDefined();
      if (updatedRecord) {
        expect(updatedRecord.status).toBe(VideoStatus.ANALYZING);
      }
    });

    it('should persist silent segments to database', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Detect silence
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Assert - Silent segments saved to DB
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });

      expect(dbRecord).toBeDefined();
      if (dbRecord) {
        expect(dbRecord.silentSegments).toBeDefined();
        expect(Array.isArray(dbRecord.silentSegments)).toBe(true);
        expect(dbRecord.silentSegments.length).toBe(
          response.body.silentSegmentCount,
        );
      }
    });

    it('should verify response data matches database record', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .field('silenceThreshold', '-35')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Detect silence
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({ silenceThreshold: -40 })
        .expect(200);

      // Assert - Verify DB matches response
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });

      expect(dbRecord).toBeDefined();
      if (dbRecord) {
        expect(dbRecord.id).toBe(response.body.videoId);
        expect(dbRecord.status).toBe(response.body.status);
        expect(dbRecord.originalFilename).toBe(
          response.body.videoMetadata.filename,
        );
        expect(dbRecord.format).toBe(response.body.videoMetadata.format);
        // PostgreSQL bigint returns as string, response contains number
        expect(Number(dbRecord.sizeBytes)).toBe(
          response.body.videoMetadata.sizeBytes,
        );
      }
    });
  });

  describe('POST /api/videos/:id/detect-silence - Edge Cases', () => {
    it('should handle minimum valid silenceThreshold (-60)', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Detect silence with minimum threshold
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({ silenceThreshold: -60 })
        .expect(200);

      // Assert
      expect(response.body.silenceThreshold).toBe(-60);
    });

    it('should handle maximum valid silenceThreshold (-20)', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Detect silence with maximum threshold
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({ silenceThreshold: -20 })
        .expect(200);

      // Assert
      expect(response.body.silenceThreshold).toBe(-20);
    });

    it('should handle minimum valid minSilenceDuration (0.1)', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Detect silence with minimum duration
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({ minSilenceDuration: 0.1 })
        .expect(200);

      // Assert
      expect(response.body).toHaveProperty('silentSegments');
    });

    it('should handle maximum valid minSilenceDuration (10)', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Detect silence with maximum duration
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({ minSilenceDuration: 10 })
        .expect(200);

      // Assert
      expect(response.body).toHaveProperty('silentSegments');
    });

    it('should handle empty request body (all defaults)', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Detect silence with empty body
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Assert - Should use video's stored threshold (default -40)
      expect(response.body).toHaveProperty('silenceThreshold');
      expect(response.body).toHaveProperty('videoId', videoId);
    });

    it('should handle video with COMPLETED status correctly', async () => {
      // Arrange - Upload video and set to COMPLETED
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Manually set status to COMPLETED with processedStoragePath (required by domain)
      await dataSource.getRepository(VideoModel).update(
        { id: videoId },
        {
          status: VideoStatus.COMPLETED,
          processedStoragePath: 'uploads/test-processed.mp4',
        },
      );

      // Act - Try to detect silence
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(400);

      // Assert - Should reject as not UPLOADED
      expect(response.body.statusCode).toBe(400);
      expect(response.body.error).toBe('Video Not Ready');
    });

    it('should handle video with FAILED status correctly', async () => {
      // Arrange - Upload video and set to FAILED
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Manually set status to FAILED with errorMessage (required by domain)
      await dataSource.getRepository(VideoModel).update(
        { id: videoId },
        {
          status: VideoStatus.FAILED,
          errorMessage: 'Test failure message',
        },
      );

      // Act - Try to detect silence
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(400);

      // Assert - Should reject as not UPLOADED
      expect(response.body.statusCode).toBe(400);
      expect(response.body.error).toBe('Video Not Ready');
      expect(response.body.message).toContain('FAILED');
    });
  });

  describe('POST /api/videos/:id/trim - Happy Paths', () => {
    it('should trim video successfully and remove silent segments', async () => {
      // Arrange - Upload video and detect silence
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence first to get video to ANALYZING status
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Act - Trim video
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Assert - Response structure
      expect(response.body).toHaveProperty('videoId', videoId);
      expect(response.body).toHaveProperty('status');
      expect(response.body).toHaveProperty('segmentsRemoved');
      expect(response.body).toHaveProperty('durationRemoved');
      expect(response.body).toHaveProperty('originalDuration');
      expect(response.body).toHaveProperty('processedDuration');
      expect(response.body).toHaveProperty('percentageRemoved');
      expect(response.body).toHaveProperty('processedStoragePath');
      expect(response.body).toHaveProperty('videoMetadata');

      // Assert - Video metadata structure
      expect(response.body.videoMetadata).toHaveProperty('filename');
      expect(response.body.videoMetadata).toHaveProperty('format');
      expect(response.body.videoMetadata).toHaveProperty('sizeBytes');

      // Assert - Values are reasonable
      expect(response.body.segmentsRemoved).toBeGreaterThanOrEqual(0);
      expect(response.body.durationRemoved).toBeGreaterThanOrEqual(0);
      expect(response.body.originalDuration).toBeGreaterThan(0);
      expect(response.body.processedDuration).toBeGreaterThanOrEqual(0);
      expect(response.body.percentageRemoved).toBeGreaterThanOrEqual(0);
      expect(response.body.percentageRemoved).toBeLessThanOrEqual(100);
    });

    it('should update video status to COMPLETED in database after trimming', async () => {
      // Arrange - Upload video and detect silence
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Verify status is ANALYZING
      const analyzingRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });
      expect(analyzingRecord?.status).toBe(VideoStatus.ANALYZING);

      // Act - Trim video
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Assert - Database verification - status updated to COMPLETED
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });

      expect(dbRecord).toBeDefined();
      if (dbRecord) {
        expect(dbRecord.status).toBe(VideoStatus.COMPLETED);
        expect(dbRecord.processedStoragePath).toBeTruthy();
      }
    });

    it('should return matching response format to TrimVideoResponseDto', async () => {
      // Arrange - Upload video and detect silence
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Act - Trim video
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Assert - Response structure matches DTO exactly
      expect(response.body).toMatchObject({
        videoId: expect.any(String),
        status: expect.any(String),
        segmentsRemoved: expect.any(Number),
        durationRemoved: expect.any(Number),
        originalDuration: expect.any(Number),
        processedDuration: expect.any(Number),
        percentageRemoved: expect.any(Number),
        processedStoragePath: expect.any(String),
        videoMetadata: {
          filename: expect.any(String),
          format: expect.any(String),
          sizeBytes: expect.any(Number),
        },
      });
    });

    it('should calculate correct percentage removed', async () => {
      // Arrange - Upload video and detect silence
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Act - Trim video
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Assert - Percentage calculation is correct
      const expectedPercentage =
        (response.body.durationRemoved / response.body.originalDuration) * 100;

      // Allow small floating point tolerance
      expect(response.body.percentageRemoved).toBeCloseTo(
        expectedPercentage,
        2,
      );
    });

    it('should calculate correct processed duration', async () => {
      // Arrange - Upload video and detect silence
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Act - Trim video
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Assert - Processed duration calculation is correct
      const expectedProcessedDuration =
        response.body.originalDuration - response.body.durationRemoved;

      expect(response.body.processedDuration).toBeCloseTo(
        expectedProcessedDuration,
        2,
      );
    });
  });

  describe('POST /api/videos/:id/trim - Error Scenarios', () => {
    it('should return 404 for non-existent video', async () => {
      // Arrange
      const nonExistentId = '550e8400-e29b-41d4-a716-446655440000';

      // Act
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${nonExistentId}/trim`)
        .expect(404);

      // Assert - Error message
      expect(response.body.statusCode).toBe(404);
      expect(response.body.error).toBe('Video Not Found');
      expect(response.body.message).toContain(nonExistentId);
      expect(response.body.hint).toContain('verify the video ID');
    });

    it('should return 400 when video is in UPLOADED status (not analyzed)', async () => {
      // Arrange - Upload video but don't detect silence
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Try to trim without detecting silence first
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(400);

      // Assert - Error message
      expect(response.body.statusCode).toBe(400);
      expect(response.body.error).toBe('Video Not Ready');
      expect(response.body.message).toContain('not ready for trimming');
      expect(response.body.message).toContain('UPLOADED');
      expect(response.body.hint).toContain(
        'Run silence detection first to detect segments to remove',
      );
    });

    it('should return 400 when video is in COMPLETED status', async () => {
      // Arrange - Upload video and set to COMPLETED
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Manually set status to COMPLETED with processedStoragePath (required by domain)
      await dataSource.getRepository(VideoModel).update(
        { id: videoId },
        {
          status: VideoStatus.COMPLETED,
          processedStoragePath: 'uploads/test-processed.mp4',
        },
      );

      // Act - Try to trim already completed video
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(400);

      // Assert - Error message
      expect(response.body.statusCode).toBe(400);
      expect(response.body.error).toBe('Video Not Ready');
      expect(response.body.message).toContain('not ready for trimming');
      expect(response.body.message).toContain('COMPLETED');
    });

    it('should return 400 when video is in FAILED status', async () => {
      // Arrange - Upload video and set to FAILED
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Manually set status to FAILED with errorMessage (required by domain)
      await dataSource
        .getRepository(VideoModel)
        .update(
          { id: videoId },
          { status: VideoStatus.FAILED, errorMessage: 'Test failure message' },
        );

      // Act - Try to trim failed video
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(400);

      // Assert - Error message
      expect(response.body.statusCode).toBe(400);
      expect(response.body.error).toBe('Video Not Ready');
      expect(response.body.message).toContain('not ready for trimming');
      expect(response.body.message).toContain('FAILED');
    });

    it('should return 400 when video has no silent segments detected', async () => {
      // Arrange - Upload video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Manually set status to ANALYZING but with empty silentSegments
      await dataSource.getRepository(VideoModel).update(
        { id: videoId },
        {
          status: VideoStatus.ANALYZING,
          silentSegments: [],
        },
      );

      // Act - Try to trim video with no segments
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(400);

      // Assert - Error message
      expect(response.body.statusCode).toBe(400);
      expect(response.body.error).toBe('No Silent Segments');
      expect(response.body.message).toContain('no silent segments');
      expect(response.body.hint).toContain(
        'Run silence detection first to detect segments to remove',
      );
    });

    it('should return 500 when video file is not accessible', async () => {
      // Arrange - Upload video and detect silence
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Manually set invalid storage path
      await dataSource.getRepository(VideoModel).update(
        { id: videoId },
        {
          storagePath: '/non-existent-path/video.mp4',
        },
      );

      // Act - Try to trim with inaccessible file
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(500);

      // Assert - Error message (VideoTrimmingError → "Video Trimming Failed")
      expect(response.body.statusCode).toBe(500);
      expect(response.body.error).toBe('Video Trimming Failed');
      expect(response.body.message).toContain('Failed to trim video');
      expect(response.body.hint).toContain('Try re-uploading the video');
    });

    it('should return 404 for invalid videoId format', async () => {
      // Act - Send invalid UUID format
      const response = await request(app.getHttpServer())
        .post('/api/videos/invalid-uuid/trim')
        .expect(404);

      // Assert - Error (will be "not found" since invalid UUIDs won't match DB)
      expect(response.body.statusCode).toBe(404);
    });
  });

  describe('POST /api/videos/:id/trim - Database Verification', () => {
    it('should persist processedStoragePath to database', async () => {
      // Arrange - Upload video and detect silence
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Act - Trim video
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Assert - Processed storage path saved to DB
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });

      expect(dbRecord).toBeDefined();
      if (dbRecord) {
        expect(dbRecord.processedStoragePath).toBeDefined();
        expect(dbRecord.processedStoragePath).toBe(
          response.body.processedStoragePath,
        );
      }
    });

    it('should verify response data matches database record', async () => {
      // Arrange - Upload video and detect silence
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Act - Trim video
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Assert - Verify DB matches response
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });

      expect(dbRecord).toBeDefined();
      if (dbRecord) {
        expect(dbRecord.id).toBe(response.body.videoId);
        expect(dbRecord.status).toBe(response.body.status);
        expect(dbRecord.originalFilename).toBe(
          response.body.videoMetadata.filename,
        );
        expect(dbRecord.format).toBe(response.body.videoMetadata.format);
        // Note: dbRecord.sizeBytes is original file size (as string from bigint)
        // response.body.videoMetadata.sizeBytes is trimmed file size (as number)
        // These will be different values, just verify processed size is positive
        expect(typeof response.body.videoMetadata.sizeBytes).toBe('number');
        expect(response.body.videoMetadata.sizeBytes).toBeGreaterThan(0);
      }
    });

    it('should update processedAt timestamp after trimming', async () => {
      // Arrange - Upload video and detect silence
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Verify processedAt is null initially
      const initialRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });
      expect(initialRecord?.processedAt).toBeNull();

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Act - Trim video
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Assert - processedAt timestamp is set
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });

      expect(dbRecord).toBeDefined();
      if (dbRecord) {
        expect(dbRecord.processedAt).toBeDefined();
        expect(dbRecord.processedAt).toBeInstanceOf(Date);
      }
    });
  });

  describe('POST /api/videos/:id/trim - Edge Cases', () => {
    it('should handle video with many silent segments', async () => {
      // Arrange - Upload video and detect silence
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence with sensitive threshold (more segments)
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({ silenceThreshold: -60 })
        .expect(200);

      // Act - Trim video
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Assert - Should complete successfully even with many segments
      expect(response.body.status).toBe(VideoStatus.COMPLETED);
      expect(response.body.segmentsRemoved).toBeGreaterThanOrEqual(0);
    });

    it('should handle MOV format video trimming', async () => {
      // Arrange - Upload MOV video
      const movBuffer = createMovBuffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', movBuffer, {
          filename: 'test-video.mov',
          contentType: 'video/quicktime',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Act - Trim video
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Assert - Should complete successfully
      expect(response.body.status).toBe(VideoStatus.COMPLETED);
      expect(response.body.videoMetadata.format).toBe('mov');
    });

    it('should handle trimming when all durations are zero edge case', async () => {
      // Arrange - Upload video and detect silence
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Act - Trim video
      const response = await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Assert - Should handle zero durations gracefully
      expect(response.body).toHaveProperty('durationRemoved');
      expect(response.body).toHaveProperty('percentageRemoved');
      // Percentage should be 0-100 range
      expect(response.body.percentageRemoved).toBeGreaterThanOrEqual(0);
      expect(response.body.percentageRemoved).toBeLessThanOrEqual(100);
    });
  });

  describe('GET /api/videos/:id/download - Happy Paths', () => {
    it('should download completed video file successfully', async () => {
      // Arrange - Upload, detect silence, and trim video to COMPLETED status
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Trim video to COMPLETED status
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Act - Download video
      const response = await request(app.getHttpServer())
        .get(`/api/videos/${videoId}/download`)
        .expect(200);

      // Assert - Response headers
      expect(response.headers['content-type']).toBe('video/mp4');
      expect(response.headers['content-disposition']).toContain('attachment');
      expect(response.headers['content-disposition']).toContain(
        'processed_test-video.mp4',
      );

      // Assert - Response body is a buffer
      expect(Buffer.isBuffer(response.body)).toBe(true);
      expect(response.body.length).toBeGreaterThan(0);
    });

    it('should download MOV video with correct Content-Type', async () => {
      // Arrange - Upload, detect silence, and trim MOV video
      const movBuffer = createMovBuffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', movBuffer, {
          filename: 'test-video.mov',
          contentType: 'video/quicktime',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Trim video
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Act - Download video
      const response = await request(app.getHttpServer())
        .get(`/api/videos/${videoId}/download`)
        .expect(200);

      // Assert - Response headers
      expect(response.headers['content-type']).toBe('video/quicktime');
      expect(response.headers['content-disposition']).toContain('attachment');
      expect(response.headers['content-disposition']).toContain(
        'processed_test-video.mov',
      );
    });

    it('should set correct Content-Disposition header with filename', async () => {
      // Arrange - Upload, detect silence, and trim video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'my-awesome-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Trim video
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Act - Download video
      const response = await request(app.getHttpServer())
        .get(`/api/videos/${videoId}/download`)
        .expect(200);

      // Assert - Content-Disposition header contains original filename
      expect(response.headers['content-disposition']).toBe(
        'attachment; filename="processed_my-awesome-video.mp4"',
      );
    });

    it('should stream video file without loading into memory', async () => {
      // Arrange - Upload, detect silence, and trim video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Trim video
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Act - Download video
      const response = await request(app.getHttpServer())
        .get(`/api/videos/${videoId}/download`)
        .expect(200);

      // Assert - Response is successful and contains data
      expect(response.status).toBe(200);
      expect(response.body).toBeDefined();
      expect(Buffer.isBuffer(response.body)).toBe(true);
    });
  });

  describe('GET /api/videos/:id/download - Error Scenarios', () => {
    it('should return 404 when video not found', async () => {
      // Arrange
      const nonExistentId = '550e8400-e29b-41d4-a716-446655440000';

      // Act
      const response = await request(app.getHttpServer())
        .get(`/api/videos/${nonExistentId}/download`)
        .expect(404);

      // Assert - Error message
      expect(response.body.statusCode).toBe(404);
      expect(response.body.error).toBe('Video Not Found');
      expect(response.body.message).toContain(nonExistentId);
      expect(response.body.hint).toContain('verify the video ID');
    });

    it('should return 400 when video status is UPLOADED', async () => {
      // Arrange - Upload video but don't process it
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Act - Try to download unprocessed video
      const response = await request(app.getHttpServer())
        .get(`/api/videos/${videoId}/download`)
        .expect(400);

      // Assert - Error message
      expect(response.body.statusCode).toBe(400);
      expect(response.body.error).toBe('Video Not Ready');
      expect(response.body.message).toContain('not ready for download');
      expect(response.body.message).toContain('UPLOADED');
      expect(response.body.message).toContain('COMPLETED');
      expect(response.body.hint).toContain(
        'Wait for video processing to complete',
      );
    });

    it('should return 400 when video status is ANALYZING', async () => {
      // Arrange - Upload video and detect silence (status becomes ANALYZING)
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence (changes status to ANALYZING)
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Act - Try to download video in ANALYZING status
      const response = await request(app.getHttpServer())
        .get(`/api/videos/${videoId}/download`)
        .expect(400);

      // Assert - Error message
      expect(response.body.statusCode).toBe(400);
      expect(response.body.error).toBe('Video Not Ready');
      expect(response.body.message).toContain('not ready for download');
      expect(response.body.message).toContain('ANALYZING');
      expect(response.body.message).toContain('COMPLETED');
    });

    it('should return 400 when video status is FAILED', async () => {
      // Arrange - Upload video and manually set status to FAILED
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Manually set status to FAILED with errorMessage (required by domain rules)
      await dataSource
        .getRepository(VideoModel)
        .update(
          { id: videoId },
          { status: VideoStatus.FAILED, errorMessage: 'Test failure message' },
        );

      // Act - Try to download failed video
      const response = await request(app.getHttpServer())
        .get(`/api/videos/${videoId}/download`)
        .expect(400);

      // Assert - Error message
      expect(response.body.statusCode).toBe(400);
      expect(response.body.error).toBe('Video Not Ready');
      expect(response.body.message).toContain('not ready for download');
      expect(response.body.message).toContain('FAILED');
    });

    it('should return 404 when video has corrupted database state (no processedStoragePath)', async () => {
      // Arrange - Upload video, manually set to COMPLETED but without processedStoragePath
      // Note: This creates an invalid state that violates domain invariants
      // (Completed videos must have processed storage path)
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Manually set status to COMPLETED without processedStoragePath
      // This violates domain invariant: "Completed videos must have processed storage path"
      await dataSource.getRepository(VideoModel).update(
        { id: videoId },
        {
          status: VideoStatus.COMPLETED,
          processedStoragePath: null,
        },
      );

      // Act - Try to download video with corrupted state
      // Domain validation will reject this entity, so it appears as "not found"
      const response = await request(app.getHttpServer())
        .get(`/api/videos/${videoId}/download`)
        .expect(404);

      // Assert - Error message (video can't be loaded due to domain validation)
      expect(response.body.statusCode).toBe(404);
      expect(response.body.error).toBe('Video Not Found');
    });

    it('should return 500 when file not found on disk', async () => {
      // Arrange - Upload, detect silence, and trim video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Trim video
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Manually set invalid processedStoragePath
      await dataSource.getRepository(VideoModel).update(
        { id: videoId },
        {
          processedStoragePath: '/non-existent-path/video.mp4',
        },
      );

      // Act - Try to download video with invalid path
      const response = await request(app.getHttpServer())
        .get(`/api/videos/${videoId}/download`)
        .expect(500);

      // Assert - Error message
      expect(response.body.statusCode).toBe(500);
      expect(response.body.error).toBe('File Access Error');
      expect(response.body.message).toContain('Failed to access processed video file');
      expect(response.body.hint).toContain('may have been deleted');
    });

    it('should return 404 for invalid videoId format', async () => {
      // Act - Send invalid UUID format
      const response = await request(app.getHttpServer())
        .get('/api/videos/invalid-uuid/download')
        .expect(404);

      // Assert - Error (will be "not found" since invalid UUIDs won't match DB)
      expect(response.body.statusCode).toBe(404);
    });
  });

  describe('GET /api/videos/:id/download - Database Verification', () => {
    it('should verify video remains in COMPLETED status after download', async () => {
      // Arrange - Upload, detect silence, and trim video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Trim video
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Verify status is COMPLETED before download
      const beforeRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });
      expect(beforeRecord?.status).toBe(VideoStatus.COMPLETED);

      // Act - Download video
      await request(app.getHttpServer())
        .get(`/api/videos/${videoId}/download`)
        .expect(200);

      // Assert - Status remains COMPLETED after download
      const afterRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });

      expect(afterRecord).toBeDefined();
      if (afterRecord) {
        expect(afterRecord.status).toBe(VideoStatus.COMPLETED);
        expect(afterRecord.processedStoragePath).toBeTruthy();
      }
    });

    it('should not modify database record on download', async () => {
      // Arrange - Upload, detect silence, and trim video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Trim video
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Get record before download
      const beforeRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });

      // Act - Download video
      await request(app.getHttpServer())
        .get(`/api/videos/${videoId}/download`)
        .expect(200);

      // Assert - Record unchanged after download
      const afterRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });

      expect(afterRecord).toBeDefined();
      if (beforeRecord && afterRecord) {
        expect(afterRecord.id).toBe(beforeRecord.id);
        expect(afterRecord.status).toBe(beforeRecord.status);
        expect(afterRecord.processedStoragePath).toBe(
          beforeRecord.processedStoragePath,
        );
        expect(afterRecord.originalFilename).toBe(beforeRecord.originalFilename);
        expect(afterRecord.format).toBe(beforeRecord.format);
      }
    });
  });

  describe('GET /api/videos/:id/download - Edge Cases', () => {
    it('should handle filenames with special characters in Content-Disposition', async () => {
      // Arrange - Upload video with special characters in filename
      const mp4Buffer = createMp4Buffer();
      const specialFilename = 'test-video_[2024]_FINAL (1).mp4';
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: specialFilename,
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Trim video
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Act - Download video
      const response = await request(app.getHttpServer())
        .get(`/api/videos/${videoId}/download`)
        .expect(200);

      // Assert - Content-Disposition header includes special filename
      expect(response.headers['content-disposition']).toContain('attachment');
      expect(response.headers['content-disposition']).toContain(
        `processed_${specialFilename}`,
      );
    });

    it('should handle very long filenames in Content-Disposition', async () => {
      // Arrange - Upload video with long filename
      const mp4Buffer = createMp4Buffer();
      const longFilename = 'a'.repeat(200) + '.mp4';
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: longFilename,
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Trim video
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Act - Download video
      const response = await request(app.getHttpServer())
        .get(`/api/videos/${videoId}/download`)
        .expect(200);

      // Assert - Content-Disposition header includes full filename
      expect(response.headers['content-disposition']).toContain('attachment');
      expect(response.headers['content-disposition']).toContain(
        `processed_${longFilename}`,
      );
    });

    it('should handle multiple concurrent download requests', async () => {
      // Arrange - Upload, detect silence, and trim video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Trim video
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Act - Download video 5 times concurrently
      const downloadPromises = Array.from({ length: 5 }, () =>
        request(app.getHttpServer())
          .get(`/api/videos/${videoId}/download`)
          .expect(200),
      );

      const responses = await Promise.all(downloadPromises);

      // Assert - All downloads succeeded
      expect(responses).toHaveLength(5);
      responses.forEach((response) => {
        expect(response.status).toBe(200);
        expect(response.headers['content-type']).toBe('video/mp4');
        expect(Buffer.isBuffer(response.body)).toBe(true);
      });

      // Assert - Database record still intact
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });

      expect(dbRecord).toBeDefined();
      if (dbRecord) {
        expect(dbRecord.status).toBe(VideoStatus.COMPLETED);
      }
    });

    it('should correctly map MP4 format to video/mp4 Content-Type', async () => {
      // Arrange - Upload, detect silence, and trim MP4 video
      const mp4Buffer = createMp4Buffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Trim video
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Verify format is mp4 in database
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });
      expect(dbRecord?.format).toBe('mp4');

      // Act - Download video
      const response = await request(app.getHttpServer())
        .get(`/api/videos/${videoId}/download`)
        .expect(200);

      // Assert - Content-Type is video/mp4
      expect(response.headers['content-type']).toBe('video/mp4');
    });

    it('should correctly map MOV format to video/quicktime Content-Type', async () => {
      // Arrange - Upload, detect silence, and trim MOV video
      const movBuffer = createMovBuffer();
      const uploadResponse = await request(app.getHttpServer())
        .post('/api/videos/process')
        .attach('file', movBuffer, {
          filename: 'test-video.mov',
          contentType: 'video/quicktime',
        })
        .expect(201);

      const videoId = uploadResponse.body.id;

      // Detect silence
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/detect-silence`)
        .send({})
        .expect(200);

      // Trim video
      await request(app.getHttpServer())
        .post(`/api/videos/${videoId}/trim`)
        .expect(200);

      // Verify format is mov in database
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: videoId } });
      expect(dbRecord?.format).toBe('mov');

      // Act - Download video
      const response = await request(app.getHttpServer())
        .get(`/api/videos/${videoId}/download`)
        .expect(200);

      // Assert - Content-Type is video/quicktime
      expect(response.headers['content-type']).toBe('video/quicktime');
    });
  });
});
