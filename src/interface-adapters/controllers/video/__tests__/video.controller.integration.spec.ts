import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../../../../frameworks/web/app.module';
import { VideoModel } from '../../../repositories/video/models/video.model';
import { VideoStatus } from '../../../../domains/core/video/enums/video-status.enum';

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
 */
describe('VideoController - Integration Tests', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  // Test file helpers
  const createMp4Buffer = (): Buffer => {
    // Minimal valid MP4 header (simplified for testing)
    // Real MP4 would have more structure, but this is enough for tests
    return Buffer.from('ftypisom' + 'A'.repeat(1000)); // ~1KB test file
  };

  const createMovBuffer = (): Buffer => {
    // Minimal valid MOV header (QuickTime)
    return Buffer.from('ftypqt  ' + 'B'.repeat(1000)); // ~1KB test file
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
        expect(dbRecord.sizeBytes).toBe(response.body.sizeBytes);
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
      expect(response.body.message).toContain('Empty file');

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

      // Assert
      expect(response.body.statusCode).toBe(400);
      expect(response.body.message).toContain('No file uploaded');
    });

    it('should handle invalid silenceThreshold gracefully', async () => {
      // Arrange
      const mp4Buffer = createMp4Buffer();

      // Act - Send non-numeric silenceThreshold
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .field('silenceThreshold', 'invalid')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(400);

      // Assert
      expect(response.body.statusCode).toBe(400);
    });

    it('should reject silenceThreshold out of valid range', async () => {
      // Arrange
      const mp4Buffer = createMp4Buffer();

      // Act - Send silenceThreshold below minimum (-60)
      const response = await request(app.getHttpServer())
        .post('/api/videos/process')
        .field('silenceThreshold', '-70')
        .attach('file', mp4Buffer, {
          filename: 'test-video.mp4',
          contentType: 'video/mp4',
        })
        .expect(400);

      // Assert
      expect(response.body.statusCode).toBe(400);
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
        expect(dbRecord.sizeBytes).toBe(response.body.sizeBytes);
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
        expect(dbRecord.sizeBytes).toBe(response.body.sizeBytes);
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
        expect(dbRecord.sizeBytes).toBeGreaterThan(0);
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
});
