/**
 * Video Repository Module Exports
 *
 * Public interface for video repository implementation.
 * Import from this file to ensure clean dependency management.
 */

// Repository implementation
export { VideoRepository } from './video.repository';

// ORM models (for TypeORM configuration only - don't use directly in business logic)
export { VideoModel } from './models/video.model';

// Mappers (for testing or specialized use - repository handles mapping internally)
export { VideoMapper } from './mappers/video.mapper';
