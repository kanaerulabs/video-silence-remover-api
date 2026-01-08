import { IVideoRepository } from '../../../src/domains/core/video/repositories/video.repository.interface';
import { Video } from '../../../src/domains/core/video/entities/video.entity';
import { VideoStatus } from '../../../src/domains/core/video/enums/video-status.enum';

/**
 * MockVideoRepository
 *
 * In-memory mock implementation of IVideoRepository for unit testing.
 * Provides isolated state management for test scenarios.
 */
export class MockVideoRepository implements IVideoRepository {
  private videos: Map<string, Video> = new Map();

  async save(video: Video): Promise<Video> {
    this.videos.set(video.id, video);
    return video;
  }

  async findById(id: string): Promise<Video | null> {
    return this.videos.get(id) || null;
  }

  async update(video: Video): Promise<Video> {
    this.videos.set(video.id, video);
    return video;
  }

  async delete(id: string): Promise<void> {
    this.videos.delete(id);
  }

  async findByStatus(status: VideoStatus): Promise<Video[]> {
    return Array.from(this.videos.values()).filter(
      (video) => video.status === status,
    );
  }

  async findByDateRange(startDate: Date, endDate: Date): Promise<Video[]> {
    return Array.from(this.videos.values()).filter(
      (video) => video.createdAt >= startDate && video.createdAt <= endDate,
    );
  }

  async exists(id: string): Promise<boolean> {
    return this.videos.has(id);
  }

  async countByStatus(status: VideoStatus): Promise<number> {
    return Array.from(this.videos.values()).filter(
      (video) => video.status === status,
    ).length;
  }

  /**
   * Test helper: Reset state between tests
   */
  reset(): void {
    this.videos.clear();
  }

  /**
   * Test helper: Get all videos
   */
  getAll(): Video[] {
    return Array.from(this.videos.values());
  }
}
