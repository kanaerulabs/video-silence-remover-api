import { Video } from '../entities/video.entity';
import { VideoStatus } from '../enums/video-status.enum';

/**
 * IVideoRepository
 *
 * Repository interface for Video aggregate persistence.
 * Defines contract for storing and retrieving video entities.
 *
 * Implementation resides in interface-adapters layer (data/repositories).
 */
export interface IVideoRepository {
  /**
   * Save a new video entity
   *
   * @param video - Video entity to persist
   * @returns Promise resolving to saved video
   */
  save(video: Video): Promise<Video>;

  /**
   * Find video by ID
   *
   * @param id - Video ID
   * @returns Promise resolving to video or null if not found
   */
  findById(id: string): Promise<Video | null>;

  /**
   * Update existing video entity
   *
   * @param video - Video entity with updated state
   * @returns Promise resolving to updated video
   */
  update(video: Video): Promise<Video>;

  /**
   * Delete video by ID
   *
   * @param id - Video ID
   * @returns Promise resolving when deletion is complete
   */
  delete(id: string): Promise<void>;

  /**
   * Find videos by status
   *
   * @param status - Video processing status
   * @returns Promise resolving to array of matching videos
   */
  findByStatus(status: VideoStatus): Promise<Video[]>;

  /**
   * Find videos created within a date range
   *
   * @param startDate - Range start date
   * @param endDate - Range end date
   * @returns Promise resolving to array of matching videos
   */
  findByDateRange(startDate: Date, endDate: Date): Promise<Video[]>;

  /**
   * Check if video exists by ID
   *
   * @param id - Video ID
   * @returns Promise resolving to true if video exists
   */
  exists(id: string): Promise<boolean>;

  /**
   * Count videos by status
   *
   * @param status - Video processing status
   * @returns Promise resolving to count
   */
  countByStatus(status: VideoStatus): Promise<number>;
}
