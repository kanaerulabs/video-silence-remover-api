import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
import { IVideoRepository } from '../../../domains/core/video/repositories/video.repository.interface';
import { Video } from '../../../domains/core/video/entities/video.entity';
import { VideoStatus } from '../../../domains/core/video/enums/video-status.enum';
import { VideoModel } from './models/video.model';
import { VideoMapper } from './mappers/video.mapper';

/**
 * VideoRepository - TypeORM Implementation
 *
 * Concrete implementation of IVideoRepository using TypeORM for PostgreSQL.
 * Handles all persistence operations for Video aggregate root.
 *
 * Design Pattern: Repository Pattern
 * - Encapsulates data access logic
 * - Provides domain-centric interface
 * - Maps between domain entities and ORM models
 *
 * NestJS Integration:
 * - Injectable service for dependency injection
 * - Uses TypeORM Repository for database operations
 */
@Injectable()
export class VideoRepository implements IVideoRepository {
  constructor(
    @InjectRepository(VideoModel)
    private readonly videoRepository: Repository<VideoModel>,
  ) {}

  /**
   * Save a new video entity
   *
   * @param video - Video domain entity to persist
   * @returns Promise resolving to saved video
   * @throws Error if database operation fails
   */
  async save(video: Video): Promise<Video> {
    try {
      // Convert domain entity to ORM model
      const model = VideoMapper.toModel(video);

      // Persist to database
      const savedModel = await this.videoRepository.save(model);

      // Convert back to domain entity
      return VideoMapper.toDomain(savedModel);
    } catch (error) {
      throw new Error(
        `Failed to save video ${video.id}: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Find video by ID
   *
   * @param id - Video UUID
   * @returns Promise resolving to video or null if not found
   * @throws Error if database operation fails
   */
  async findById(id: string): Promise<Video | null> {
    try {
      const model = await this.videoRepository.findOne({
        where: { id },
      });

      if (!model) {
        return null;
      }

      return VideoMapper.toDomain(model);
    } catch (error) {
      throw new Error(
        `Failed to find video ${id}: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Update existing video entity
   *
   * @param video - Video entity with updated state
   * @returns Promise resolving to updated video
   * @throws Error if video not found or database operation fails
   */
  async update(video: Video): Promise<Video> {
    try {
      // Check if video exists
      const exists = await this.exists(video.id);
      if (!exists) {
        throw new Error(`Video ${video.id} not found`);
      }

      // Convert domain entity to ORM model
      const model = VideoMapper.toModel(video);

      // Update in database
      await this.videoRepository.save(model);

      // Return updated domain entity
      return video;
    } catch (error) {
      throw new Error(
        `Failed to update video ${video.id}: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Delete video by ID
   *
   * @param id - Video UUID
   * @returns Promise resolving when deletion is complete
   * @throws Error if database operation fails
   */
  async delete(id: string): Promise<void> {
    try {
      const result = await this.videoRepository.delete({ id });

      if (result.affected === 0) {
        throw new Error(`Video ${id} not found`);
      }
    } catch (error) {
      throw new Error(
        `Failed to delete video ${id}: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Find videos by status
   *
   * @param status - Video processing status
   * @returns Promise resolving to array of matching videos
   * @throws Error if database operation fails
   */
  async findByStatus(status: VideoStatus): Promise<Video[]> {
    try {
      const models = await this.videoRepository.find({
        where: { status },
        order: { createdAt: 'DESC' },
      });

      return VideoMapper.toDomainList(models);
    } catch (error) {
      throw new Error(
        `Failed to find videos by status ${status}: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Find videos created within a date range
   *
   * @param startDate - Range start date (inclusive)
   * @param endDate - Range end date (inclusive)
   * @returns Promise resolving to array of matching videos
   * @throws Error if database operation fails
   */
  async findByDateRange(startDate: Date, endDate: Date): Promise<Video[]> {
    try {
      // Validate date range
      if (startDate > endDate) {
        throw new Error('Start date must be before or equal to end date');
      }

      const models = await this.videoRepository.find({
        where: {
          createdAt: Between(startDate, endDate),
        },
        order: { createdAt: 'DESC' },
      });

      return VideoMapper.toDomainList(models);
    } catch (error) {
      throw new Error(
        `Failed to find videos by date range: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Check if video exists by ID
   *
   * @param id - Video UUID
   * @returns Promise resolving to true if video exists
   * @throws Error if database operation fails
   */
  async exists(id: string): Promise<boolean> {
    try {
      const count = await this.videoRepository.count({
        where: { id },
      });

      return count > 0;
    } catch (error) {
      throw new Error(
        `Failed to check if video ${id} exists: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Count videos by status
   *
   * @param status - Video processing status
   * @returns Promise resolving to count
   * @throws Error if database operation fails
   */
  async countByStatus(status: VideoStatus): Promise<number> {
    try {
      return await this.videoRepository.count({
        where: { status },
      });
    } catch (error) {
      throw new Error(
        `Failed to count videos by status ${status}: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }
}
