import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { VideoController } from './video.controller';
import { VideoUploadUseCase } from '../../../usecases/video-upload/video-upload.usecase';
import { SilenceDetectionUseCase } from '../../../usecases/silence-detection/silence-detection.usecase';
import { VideoRepository } from '../../repositories/video/video.repository';
import { VideoModel } from '../../repositories/video/models/video.model';
import { StorageModule } from '../../services/storage/storage.module';
import { VideoProcessingModule } from '../../services/video-processing/video-processing.module';

/**
 * VideoModule
 *
 * Aggregates all video-related components:
 * - VideoController: Handles HTTP requests
 * - VideoUploadUseCase: Video upload business logic
 * - SilenceDetectionUseCase: Silence detection business logic
 * - VideoRepository: Data persistence
 * - StorageModule: File storage operations
 * - VideoProcessingModule: FFmpeg video processing
 *
 * Dependency Injection Wiring:
 * - Controller injects IVideoUploadUseCase, ISilenceDetectionUseCase
 * - Use cases inject IVideoRepository, IStorageService, IVideoProcessingService
 * - Implementations provided by this module
 */
@Module({
  imports: [
    // TypeORM for Video entity persistence
    TypeOrmModule.forFeature([VideoModel]),
    // Storage service for file uploads
    StorageModule,
    // Video processing service for FFmpeg operations
    VideoProcessingModule,
  ],
  controllers: [VideoController],
  providers: [
    // Video repository implementation
    VideoRepository,
    {
      provide: 'IVideoRepository',
      useExisting: VideoRepository,
    },

    // Video upload use case - factory creates instance with correct dependencies
    {
      provide: 'IVideoUploadUseCase',
      useFactory: (videoRepository: VideoRepository, storageService: any) => {
        return new VideoUploadUseCase(videoRepository, storageService);
      },
      inject: [VideoRepository, 'IStorageService'],
    },

    // Silence detection use case - factory creates instance with correct dependencies
    {
      provide: 'ISilenceDetectionUseCase',
      useFactory: (
        videoRepository: VideoRepository,
        videoProcessingService: any,
      ) => {
        return new SilenceDetectionUseCase(
          videoRepository,
          videoProcessingService,
        );
      },
      inject: [VideoRepository, 'IVideoProcessingService'],
    },
  ],
  exports: ['IVideoUploadUseCase', 'ISilenceDetectionUseCase'],
})
export class VideoModule {}
