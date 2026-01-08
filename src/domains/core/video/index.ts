/**
 * Video Domain - Barrel Export
 *
 * Core domain layer exports for video silence removal functionality.
 * This module provides all domain entities, value objects, enums,
 * and repository interfaces needed for video processing business logic.
 *
 * NOTE: Service interfaces (IStorageService, IVideoProcessingService) are
 * OUTPUT PORTS and belong in the use case layer (src/usecases/interfaces/).
 */

// Entities
export { Video } from './entities/video.entity';

// Value Objects
export { VideoFormat } from './value-objects/video-format.vo';
export { SilentSegment } from './value-objects/silent-segment.vo';

// Enums
export { VideoStatus } from './enums/video-status.enum';

// Repository Interfaces (INPUT PORTS - domain owns these)
export { IVideoRepository } from './repositories/video.repository.interface';
