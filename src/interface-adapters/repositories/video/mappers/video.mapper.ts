import { Video } from '../../../../domains/core/video/entities/video.entity';
import { VideoFormat } from '../../../../domains/core/video/value-objects/video-format.vo';
import { SilentSegment } from '../../../../domains/core/video/value-objects/silent-segment.vo';
import { VideoStatus } from '../../../../domains/core/video/enums/video-status.enum';
import { VideoModel } from '../models/video.model';

/**
 * VideoMapper
 *
 * Bidirectional mapper between domain Video entity and TypeORM VideoModel.
 * Handles conversion of value objects (VideoFormat, SilentSegment) to/from
 * primitive types for database storage.
 *
 * Responsibilities:
 * - Domain → ORM: Prepare domain entity for persistence
 * - ORM → Domain: Reconstruct domain entity from database row
 */
export class VideoMapper {
  /**
   * Convert domain Video entity to TypeORM VideoModel
   *
   * @param video - Domain Video entity
   * @returns VideoModel ready for persistence
   */
  static toModel(video: Video): VideoModel {
    const model = new VideoModel();

    model.id = video.id;
    model.originalFilename = video.originalFilename;
    model.format = video.format.value; // Extract string from VideoFormat VO
    model.sizeBytes = video.sizeBytes;
    model.status = video.status;
    model.silenceThreshold = video.silenceThreshold;

    // Convert SilentSegment value objects to plain objects for JSONB storage
    model.silentSegments = video.silentSegments.map((segment) => ({
      startTime: segment.startTime,
      endTime: segment.endTime,
    }));

    model.createdAt = video.createdAt;
    model.processedAt = video.processedAt ?? null;
    model.errorMessage = video.errorMessage ?? null;
    model.storagePath = video.storagePath ?? null;
    model.processedStoragePath = video.processedStoragePath ?? null;

    return model;
  }

  /**
   * Convert TypeORM VideoModel to domain Video entity
   *
   * @param model - VideoModel from database
   * @returns Reconstructed domain Video entity
   * @throws Error if model data is invalid for domain reconstruction
   */
  static toDomain(model: VideoModel): Video {
    // Reconstruct VideoFormat value object
    const format = VideoFormat.create(model.format as 'mp4' | 'mov');

    // Reconstruct SilentSegment value objects from JSONB
    // Handle null/undefined silentSegments gracefully
    const silentSegments = (model.silentSegments || []).map((segment) =>
      SilentSegment.create(segment.startTime, segment.endTime),
    );

    // Use domain factory method to reconstruct entity with validation
    // Note: PostgreSQL bigint returns as string, must convert to number
    return Video.load(
      model.id,
      model.originalFilename,
      format,
      typeof model.sizeBytes === 'string'
        ? parseInt(model.sizeBytes, 10)
        : model.sizeBytes,
      model.status as VideoStatus,
      model.silenceThreshold,
      model.createdAt,
      model.processedAt ?? undefined,
      model.errorMessage ?? undefined,
      model.storagePath ?? undefined,
      model.processedStoragePath ?? undefined,
      silentSegments,
    );
  }

  /**
   * Convert array of VideoModels to domain Video entities
   *
   * @param models - Array of VideoModels from database
   * @returns Array of domain Video entities
   */
  static toDomainList(models: VideoModel[]): Video[] {
    return models.map((model) => VideoMapper.toDomain(model));
  }
}
