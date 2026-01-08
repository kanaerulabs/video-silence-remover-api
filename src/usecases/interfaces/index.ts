/**
 * Use Case Layer - Output Port Interfaces
 *
 * These interfaces define the contracts between use cases and external systems.
 * They are OUTPUT PORTS (driven adapter interfaces) - the use case layer
 * depends on these interfaces, and the interface-adapters layer implements them.
 */

export { IStorageService } from './storage.service.interface';
export {
  IVideoProcessingService,
  VideoMetadata,
} from './video-processing.service.interface';
