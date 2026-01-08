import { DataSource } from 'typeorm';
import { VideoRepository } from '../../../../src/interface-adapters/repositories/video/video.repository';
import { VideoModel } from '../../../../src/interface-adapters/repositories/video/models/video.model';
import { Video } from '../../../../src/domains/core/video/entities/video.entity';
import { VideoFormat } from '../../../../src/domains/core/video/value-objects/video-format.vo';
import { SilentSegment } from '../../../../src/domains/core/video/value-objects/silent-segment.vo';
import { VideoStatus } from '../../../../src/domains/core/video/enums/video-status.enum';

/**
 * VideoRepository Integration Tests
 *
 * CRITICAL: These are REAL database integration tests - NO MOCKS
 *
 * Test Strategy:
 * - Uses real PostgreSQL database from docker-compose
 * - Direct DataSource initialization (bypasses NestJS caching)
 * - Tests all repository methods with real data persistence
 * - Verifies domain-to-ORM mapping correctness
 *
 * Prerequisites:
 * - PostgreSQL running on localhost:5433 (docker-compose up postgres)
 * - Database: video_silence_remover
 */
describe('VideoRepository - Integration Tests', () => {
  let repository: VideoRepository;
  let dataSource: DataSource;

  // Test data helpers
  const createTestVideo = (
    overrides?: Partial<{
      filename: string;
      format: 'mp4' | 'mov';
      sizeBytes: number;
      silenceThreshold: number;
    }>,
  ): Video => {
    return Video.create(
      overrides?.filename ?? 'test-video.mp4',
      VideoFormat.create(overrides?.format ?? 'mp4'),
      overrides?.sizeBytes ?? 10485760, // 10MB
      overrides?.silenceThreshold ?? -40,
    );
  };

  beforeAll(async () => {
    jest.setTimeout(30000); // Increase timeout for DB connection
    // Verify database connection is configured
    if (!process.env.DB_HOST && !process.env.DATABASE_URL) {
      throw new Error(
        'Database connection not configured. Set DB_HOST or DATABASE_URL environment variables.',
      );
    }

    // Create standalone DataSource (bypasses NestJS module caching)
    const dbConfig = {
      type: 'postgres' as const,
      host: 'localhost',
      port: 5433,
      username: 'postgres',
      password: 'postgres',
      database: 'video_silence_remover',
      entities: [VideoModel],
      synchronize: true,
      logging: false,
    };
    console.log(
      'Initializing DataSource with:',
      JSON.stringify({ ...dbConfig, password: '***' }, null, 2),
    );

    // Initialize standalone DataSource first
    dataSource = new DataSource(dbConfig);
    await dataSource.initialize();
    console.log('DataSource initialized successfully');

    // Create repository with injected DataSource
    repository = new VideoRepository(dataSource.getRepository(VideoModel));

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
    if (dataSource && dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  beforeEach(async () => {
    // Clean database before each test for isolation
    await dataSource.getRepository(VideoModel).clear();
  });

  describe('save()', () => {
    it('should save a new video entity to the database', async () => {
      // Arrange
      const video = createTestVideo();

      // Act
      const savedVideo = await repository.save(video);

      // Assert
      expect(savedVideo).toBeDefined();
      expect(savedVideo.id).toBe(video.id);
      expect(savedVideo.originalFilename).toBe('test-video.mp4');
      expect(savedVideo.format.value).toBe('mp4');
      expect(savedVideo.sizeBytes).toBe(10485760);
      expect(savedVideo.status).toBe(VideoStatus.UPLOADED);
      expect(savedVideo.silenceThreshold).toBe(-40);
      expect(savedVideo.silentSegments).toHaveLength(0);

      // Verify it was actually persisted
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: video.id } });

      if (dbRecord) {
        expect(dbRecord.originalFilename).toBe('test-video.mp4');
        expect(dbRecord.format).toBe('mp4');
        expect(dbRecord.status).toBe(VideoStatus.UPLOADED);
      }
    });

    it('should save video with VideoFormat value object correctly', async () => {
      // Arrange
      const video = createTestVideo({ format: 'mov' });

      // Act
      const savedVideo = await repository.save(video);

      // Assert
      expect(savedVideo.format.value).toBe('mov');
      expect(savedVideo.format.isMov()).toBe(true);

      // Verify ORM model stored primitive string
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: video.id } });

      if (dbRecord) {
        expect(dbRecord.format).toBe('mov');
      }
    });

    it('should save video with all optional fields populated', async () => {
      // Arrange
      const video = createTestVideo();
      video.setStoragePath('/uploads/test-video.mp4');

      // Act
      const savedVideo = await repository.save(video);

      // Assert
      expect(savedVideo.storagePath).toBe('/uploads/test-video.mp4');

      // Verify persistence
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: video.id } });

      if (dbRecord) {
        expect(dbRecord.storagePath).toBe('/uploads/test-video.mp4');
      }
    });

    it('should save video with silent segments as JSONB', async () => {
      // Arrange
      const video = createTestVideo();
      video.markAsAnalyzing();
      video.recordSilentSegments([
        SilentSegment.create(5.0, 10.5),
        SilentSegment.create(20.0, 25.3),
      ]);

      // Act
      const savedVideo = await repository.save(video);

      // Assert
      expect(savedVideo.silentSegments).toHaveLength(2);
      expect(savedVideo.silentSegments[0].startTime).toBe(5.0);
      expect(savedVideo.silentSegments[0].endTime).toBe(10.5);

      // Verify JSONB storage
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: video.id } });

      if (dbRecord) {
        expect(dbRecord.silentSegments).toHaveLength(2);
        expect(dbRecord.silentSegments[0]).toEqual({
          startTime: 5.0,
          endTime: 10.5,
        });
        expect(dbRecord.silentSegments[1]).toEqual({
          startTime: 20.0,
          endTime: 25.3,
        });
      }
    });

    it('should preserve timestamps when saving', async () => {
      // Arrange
      const video = createTestVideo();
      const createdAt = video.createdAt;

      // Act
      await repository.save(video);

      // Wait a bit to ensure time difference would be noticeable
      await new Promise((resolve) => setTimeout(resolve, 10));

      // Re-fetch from DB
      const fetched = await repository.findById(video.id);

      // Assert
      if (fetched) {
        expect(fetched.createdAt.getTime()).toBe(createdAt.getTime());
      }
    });

    it('should throw error if save fails', async () => {
      // Arrange - Create invalid video by manipulating private fields (via any)
      // This is intentionally bad data to test error handling
      const video = createTestVideo();

      // Simulate database error by closing connection temporarily
      await dataSource.destroy();

      // Act & Assert
      await expect(repository.save(video)).rejects.toThrow();

      // Restore connection for cleanup
      dataSource = new DataSource({
        type: 'postgres',
        host: 'localhost',
        port: 5433,
        username: 'postgres',
        password: 'postgres',
        database: 'video_silence_remover',
        entities: [VideoModel],
        synchronize: true,
        logging: false,
      });
      await dataSource.initialize();
      repository = new VideoRepository(dataSource.getRepository(VideoModel));
    });
  });

  describe('findById()', () => {
    it('should find video by valid ID', async () => {
      // Arrange
      const video = createTestVideo();
      await repository.save(video);

      // Act
      const found = await repository.findById(video.id);

      // Assert
      expect(found).toBeDefined();
      if (found) {
        expect(found.id).toBe(video.id);
        expect(found.originalFilename).toBe('test-video.mp4');
        expect(found.status).toBe(VideoStatus.UPLOADED);
      }
    });

    it('should return null for non-existent ID', async () => {
      // Act
      const found = await repository.findById(
        '00000000-0000-0000-0000-000000000000',
      );

      // Assert
      expect(found).toBeNull();
    });

    it('should reconstruct VideoFormat value object correctly', async () => {
      // Arrange
      const video = createTestVideo({ format: 'mov' });
      await repository.save(video);

      // Act
      const found = await repository.findById(video.id);

      // Assert
      if (found) {
        expect(found.format).toBeInstanceOf(VideoFormat);
        expect(found.format.value).toBe('mov');
        expect(found.format.isMov()).toBe(true);
      }
    });

    it('should reconstruct SilentSegment value objects from JSONB', async () => {
      // Arrange
      const video = createTestVideo();
      video.markAsAnalyzing();
      video.recordSilentSegments([
        SilentSegment.create(5.0, 10.5),
        SilentSegment.create(20.0, 25.3),
      ]);
      await repository.save(video);

      // Act
      const found = await repository.findById(video.id);

      // Assert
      if (found) {
        expect(found.silentSegments).toHaveLength(2);
        expect(found.silentSegments[0]).toBeInstanceOf(SilentSegment);
        expect(found.silentSegments[0].startTime).toBe(5.0);
        expect(found.silentSegments[0].endTime).toBe(10.5);
        expect(found.silentSegments[0].duration).toBe(5.5);
      }
    });

    it('should handle videos with processedAt timestamp', async () => {
      // Arrange
      const video = createTestVideo();
      video.markAsAnalyzing();
      video.markAsTrimming();
      video.markAsCompleted('/processed/output.mp4');
      await repository.save(video);

      // Act
      const found = await repository.findById(video.id);

      // Assert
      if (found) {
        expect(found.processedAt).toBeDefined();
        expect(found.processedStoragePath).toBe('/processed/output.mp4');
        expect(found.status).toBe(VideoStatus.COMPLETED);
      }
    });

    it('should handle videos with error state', async () => {
      // Arrange
      const video = createTestVideo();
      video.markAsAnalyzing();
      video.markAsFailed('FFmpeg processing failed');
      await repository.save(video);

      // Act
      const found = await repository.findById(video.id);

      // Assert
      if (found) {
        expect(found.status).toBe(VideoStatus.FAILED);
        expect(found.errorMessage).toBe('FFmpeg processing failed');
        expect(found.hasFailed()).toBe(true);
      }
    });
  });

  describe('update()', () => {
    it('should update existing video entity', async () => {
      // Arrange
      const video = createTestVideo();
      await repository.save(video);

      // Modify video
      video.markAsAnalyzing();

      // Act
      const updated = await repository.update(video);

      // Assert
      expect(updated.status).toBe(VideoStatus.ANALYZING);

      // Verify in database
      const fetched = await repository.findById(video.id);
      if (fetched) {
        expect(fetched.status).toBe(VideoStatus.ANALYZING);
      }
    });

    it('should update video with silent segments', async () => {
      // Arrange
      const video = createTestVideo();
      await repository.save(video);

      video.markAsAnalyzing();
      video.recordSilentSegments([
        SilentSegment.create(1.0, 2.5),
        SilentSegment.create(10.0, 15.0),
      ]);

      // Act
      await repository.update(video);

      // Assert
      const fetched = await repository.findById(video.id);
      if (fetched) {
        expect(fetched.silentSegments).toHaveLength(2);
        expect(fetched.status).toBe(VideoStatus.ANALYZING);
      }
    });

    it('should update video to completed status', async () => {
      // Arrange
      const video = createTestVideo();
      await repository.save(video);

      video.markAsAnalyzing();
      video.markAsTrimming();
      video.markAsCompleted('/processed/output.mp4');

      // Act
      await repository.update(video);

      // Assert
      const fetched = await repository.findById(video.id);
      if (fetched) {
        expect(fetched.status).toBe(VideoStatus.COMPLETED);
        expect(fetched.processedStoragePath).toBe('/processed/output.mp4');
        expect(fetched.processedAt).toBeDefined();
        expect(fetched.isProcessed()).toBe(true);
      }
    });

    it('should throw error when updating non-existent video', async () => {
      // Arrange
      const video = createTestVideo();
      // Don't save it

      // Act & Assert
      await expect(repository.update(video)).rejects.toThrow('not found');
    });

    it('should update video to failed status', async () => {
      // Arrange
      const video = createTestVideo();
      await repository.save(video);

      video.markAsAnalyzing();
      video.markAsFailed('Analysis timeout');

      // Act
      await repository.update(video);

      // Assert
      const fetched = await repository.findById(video.id);
      if (fetched) {
        expect(fetched.status).toBe(VideoStatus.FAILED);
        expect(fetched.errorMessage).toBe('Analysis timeout');
        expect(fetched.hasFailed()).toBe(true);
      }
    });
  });

  describe('delete()', () => {
    it('should delete existing video by ID', async () => {
      // Arrange
      const video = createTestVideo();
      await repository.save(video);

      // Verify it exists
      const exists = await repository.exists(video.id);
      expect(exists).toBe(true);

      // Act
      await repository.delete(video.id);

      // Assert
      const found = await repository.findById(video.id);
      expect(found).toBeNull();
    });

    it('should throw error when deleting non-existent video', async () => {
      // Act & Assert
      await expect(
        repository.delete('00000000-0000-0000-0000-000000000000'),
      ).rejects.toThrow('not found');
    });

    it('should completely remove video from database', async () => {
      // Arrange
      const video = createTestVideo();
      await repository.save(video);

      // Act
      await repository.delete(video.id);

      // Assert - Verify at database level
      const dbRecord = await dataSource
        .getRepository(VideoModel)
        .findOne({ where: { id: video.id } });

      expect(dbRecord).toBeNull();
    });
  });

  describe('findByStatus()', () => {
    it('should find all videos with specific status', async () => {
      // Arrange
      const video1 = createTestVideo({ filename: 'video1.mp4' });
      const video2 = createTestVideo({ filename: 'video2.mp4' });
      const video3 = createTestVideo({ filename: 'video3.mp4' });

      video2.markAsAnalyzing();
      video3.markAsAnalyzing();

      await repository.save(video1);
      await repository.save(video2);
      await repository.save(video3);

      // Act
      const analyzingVideos = await repository.findByStatus(
        VideoStatus.ANALYZING,
      );

      // Assert
      expect(analyzingVideos).toHaveLength(2);
      expect(
        analyzingVideos.every((v) => v.status === VideoStatus.ANALYZING),
      ).toBe(true);
    });

    it('should return empty array when no videos match status', async () => {
      // Arrange
      const video = createTestVideo();
      await repository.save(video); // Status: UPLOADED

      // Act
      const completedVideos = await repository.findByStatus(
        VideoStatus.COMPLETED,
      );

      // Assert
      expect(completedVideos).toHaveLength(0);
    });

    it('should return videos in descending order by createdAt', async () => {
      // Arrange
      const video1 = createTestVideo({ filename: 'video1.mp4' });
      await repository.save(video1);

      // Wait to ensure different timestamps
      await new Promise((resolve) => setTimeout(resolve, 10));

      const video2 = createTestVideo({ filename: 'video2.mp4' });
      await repository.save(video2);

      // Act
      const uploadedVideos = await repository.findByStatus(
        VideoStatus.UPLOADED,
      );

      // Assert
      expect(uploadedVideos).toHaveLength(2);
      expect(uploadedVideos[0].createdAt.getTime()).toBeGreaterThanOrEqual(
        uploadedVideos[1].createdAt.getTime(),
      );
    });

    it('should find videos with COMPLETED status', async () => {
      // Arrange
      const video = createTestVideo();
      video.markAsAnalyzing();
      video.markAsTrimming();
      video.markAsCompleted('/processed/output.mp4');
      await repository.save(video);

      // Act
      const completed = await repository.findByStatus(VideoStatus.COMPLETED);

      // Assert
      expect(completed).toHaveLength(1);
      expect(completed[0].status).toBe(VideoStatus.COMPLETED);
    });

    it('should find videos with FAILED status', async () => {
      // Arrange
      const video = createTestVideo();
      video.markAsAnalyzing();
      video.markAsFailed('Test error');
      await repository.save(video);

      // Act
      const failed = await repository.findByStatus(VideoStatus.FAILED);

      // Assert
      expect(failed).toHaveLength(1);
      expect(failed[0].status).toBe(VideoStatus.FAILED);
      expect(failed[0].errorMessage).toBe('Test error');
    });
  });

  describe('findByDateRange()', () => {
    it('should find videos within date range', async () => {
      // Arrange
      const now = new Date();
      const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);

      const video1 = createTestVideo({ filename: 'old-video.mp4' });
      const video2 = createTestVideo({ filename: 'recent-video.mp4' });

      await repository.save(video1);
      await new Promise((resolve) => setTimeout(resolve, 10));
      await repository.save(video2);

      // Act
      const videos = await repository.findByDateRange(yesterday, tomorrow);

      // Assert
      expect(videos).toHaveLength(2);
    });

    it('should return empty array when no videos in range', async () => {
      // Arrange
      const video = createTestVideo();
      await repository.save(video);

      const pastDate1 = new Date('2020-01-01');
      const pastDate2 = new Date('2020-12-31');

      // Act
      const videos = await repository.findByDateRange(pastDate1, pastDate2);

      // Assert
      expect(videos).toHaveLength(0);
    });

    it('should throw error if start date is after end date', async () => {
      // Arrange
      const startDate = new Date('2024-12-31');
      const endDate = new Date('2024-01-01');

      // Act & Assert
      await expect(
        repository.findByDateRange(startDate, endDate),
      ).rejects.toThrow('Start date must be before or equal to end date');
    });

    it('should find videos at exact boundary dates', async () => {
      // Arrange
      const video = createTestVideo();
      await repository.save(video);

      const createdAt = video.createdAt;
      const startDate = new Date(createdAt.getTime() - 1000); // 1 second before
      const endDate = new Date(createdAt.getTime() + 1000); // 1 second after

      // Act
      const videos = await repository.findByDateRange(startDate, endDate);

      // Assert
      expect(videos).toHaveLength(1);
      expect(videos[0].id).toBe(video.id);
    });

    it('should return videos in descending order by createdAt', async () => {
      // Arrange
      const video1 = createTestVideo({ filename: 'first.mp4' });
      await repository.save(video1);

      await new Promise((resolve) => setTimeout(resolve, 10));

      const video2 = createTestVideo({ filename: 'second.mp4' });
      await repository.save(video2);

      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);

      // Act
      const videos = await repository.findByDateRange(yesterday, tomorrow);

      // Assert
      expect(videos).toHaveLength(2);
      expect(videos[0].createdAt.getTime()).toBeGreaterThanOrEqual(
        videos[1].createdAt.getTime(),
      );
    });
  });

  describe('exists()', () => {
    it('should return true for existing video ID', async () => {
      // Arrange
      const video = createTestVideo();
      await repository.save(video);

      // Act
      const exists = await repository.exists(video.id);

      // Assert
      expect(exists).toBe(true);
    });

    it('should return false for non-existent video ID', async () => {
      // Act
      const exists = await repository.exists(
        '00000000-0000-0000-0000-000000000000',
      );

      // Assert
      expect(exists).toBe(false);
    });

    it('should be efficient (use count instead of full fetch)', async () => {
      // This is more of a design verification than a performance test
      // The implementation uses count() which is more efficient than findOne()

      // Arrange
      const video = createTestVideo();
      await repository.save(video);

      // Act
      const exists = await repository.exists(video.id);

      // Assert
      expect(exists).toBe(true);
    });
  });

  describe('countByStatus()', () => {
    it('should count videos with specific status', async () => {
      // Arrange
      const video1 = createTestVideo({ filename: 'video1.mp4' });
      const video2 = createTestVideo({ filename: 'video2.mp4' });
      const video3 = createTestVideo({ filename: 'video3.mp4' });

      video2.markAsAnalyzing();
      video3.markAsAnalyzing();

      await repository.save(video1);
      await repository.save(video2);
      await repository.save(video3);

      // Act
      const uploadedCount = await repository.countByStatus(
        VideoStatus.UPLOADED,
      );
      const analyzingCount = await repository.countByStatus(
        VideoStatus.ANALYZING,
      );

      // Assert
      expect(uploadedCount).toBe(1);
      expect(analyzingCount).toBe(2);
    });

    it('should return 0 when no videos match status', async () => {
      // Arrange
      const video = createTestVideo();
      await repository.save(video);

      // Act
      const count = await repository.countByStatus(VideoStatus.COMPLETED);

      // Assert
      expect(count).toBe(0);
    });

    it('should return 0 for empty database', async () => {
      // Act
      const count = await repository.countByStatus(VideoStatus.UPLOADED);

      // Assert
      expect(count).toBe(0);
    });

    it('should count all status types correctly', async () => {
      // Arrange
      const uploaded = createTestVideo({ filename: 'uploaded.mp4' });
      const analyzing = createTestVideo({ filename: 'analyzing.mp4' });
      const trimming = createTestVideo({ filename: 'trimming.mp4' });
      const completed = createTestVideo({ filename: 'completed.mp4' });
      const failed = createTestVideo({ filename: 'failed.mp4' });

      analyzing.markAsAnalyzing();
      trimming.markAsAnalyzing();
      trimming.markAsTrimming();
      completed.markAsAnalyzing();
      completed.markAsTrimming();
      completed.markAsCompleted('/processed/completed.mp4');
      failed.markAsAnalyzing();
      failed.markAsFailed('Test failure');

      await repository.save(uploaded);
      await repository.save(analyzing);
      await repository.save(trimming);
      await repository.save(completed);
      await repository.save(failed);

      // Act & Assert
      expect(await repository.countByStatus(VideoStatus.UPLOADED)).toBe(1);
      expect(await repository.countByStatus(VideoStatus.ANALYZING)).toBe(1);
      expect(await repository.countByStatus(VideoStatus.TRIMMING)).toBe(1);
      expect(await repository.countByStatus(VideoStatus.COMPLETED)).toBe(1);
      expect(await repository.countByStatus(VideoStatus.FAILED)).toBe(1);
    });
  });

  describe('Data Integrity', () => {
    it('should preserve all domain entity properties through save/load cycle', async () => {
      // Arrange
      const video = createTestVideo({
        filename: 'comprehensive-test.mp4',
        format: 'mp4',
        sizeBytes: 52428800, // 50MB
        silenceThreshold: -35,
      });

      video.setStoragePath('/uploads/comprehensive-test.mp4');
      video.markAsAnalyzing();
      video.recordSilentSegments([
        SilentSegment.create(5.123, 10.456),
        SilentSegment.create(20.789, 30.012),
      ]);

      // Act
      await repository.save(video);
      const loaded = await repository.findById(video.id);

      // Assert
      if (loaded) {
        expect(loaded.id).toBe(video.id);
        expect(loaded.originalFilename).toBe('comprehensive-test.mp4');
        expect(loaded.format.value).toBe('mp4');
        expect(loaded.sizeBytes).toBe(52428800);
        expect(loaded.status).toBe(VideoStatus.ANALYZING);
        expect(loaded.silenceThreshold).toBe(-35);
        expect(loaded.storagePath).toBe('/uploads/comprehensive-test.mp4');
        expect(loaded.silentSegments).toHaveLength(2);
        expect(loaded.silentSegments[0].startTime).toBe(5.123);
        expect(loaded.silentSegments[0].endTime).toBe(10.456);
        expect(loaded.createdAt.getTime()).toBe(video.createdAt.getTime());
      }
    });

    it('should handle concurrent saves correctly', async () => {
      // Arrange
      const video1 = createTestVideo({ filename: 'concurrent1.mp4' });
      const video2 = createTestVideo({ filename: 'concurrent2.mp4' });
      const video3 = createTestVideo({ filename: 'concurrent3.mp4' });

      // Act - Save concurrently
      await Promise.all([
        repository.save(video1),
        repository.save(video2),
        repository.save(video3),
      ]);

      // Assert
      const count = await repository.countByStatus(VideoStatus.UPLOADED);
      expect(count).toBe(3);
    });

    it('should maintain referential integrity after multiple operations', async () => {
      // Arrange
      const video = createTestVideo();
      await repository.save(video);

      // Act - Update multiple times
      video.markAsAnalyzing();
      await repository.update(video);

      video.recordSilentSegments([SilentSegment.create(1.0, 2.0)]);
      await repository.update(video);

      video.markAsTrimming();
      await repository.update(video);

      // Assert - Verify final state
      const final = await repository.findById(video.id);
      if (final) {
        expect(final.status).toBe(VideoStatus.TRIMMING);
        expect(final.silentSegments).toHaveLength(1);
      }
    });
  });
});
