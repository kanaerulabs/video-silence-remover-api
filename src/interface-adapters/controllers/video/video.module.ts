import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { VideoController } from './video.controller';
import { VideoUploadUseCase } from '../../../usecases/video-upload/video-upload.usecase';
import { VideoRepository } from '../../repositories/video/video.repository';
import { VideoModel } from '../../repositories/video/models/video.model';
import { StorageModule } from '../../services/storage/storage.module';

/**
 * VideoModule
 *
 * Aggregates all video-related components:
 * - VideoController: Handles HTTP requests
 * - VideoUploadUseCase: Business logic orchestration
 * - VideoRepository: Data persistence
 * - StorageModule: File storage operations
 *
 * Dependency Injection Wiring:
 * - Controller injects IVideoUploadUseCase
 * - Use case injects IVideoRepository and IStorageService
 * - Implementations provided by this module
 */
@Module({
  imports: [
    // TypeORM for Video entity persistence
    TypeOrmModule.forFeature([VideoModel]),
    // Storage service for file uploads
    StorageModule,
  ],
  controllers: [VideoController],
  providers: [
    // Video repository implementation
    VideoRepository,
    {
      provide: 'IVideoRepository',
      useExisting: VideoRepository,
    },

    // Video upload use case
    {
      provide: 'IVideoUploadUseCase',
      useClass: VideoUploadUseCase,
    },

    // Factory for VideoUploadUseCase with dependencies
    {
      provide: VideoUploadUseCase,
      useFactory: (videoRepository: VideoRepository, storageService: any) => {
        console.log('VideoUploadUseCase factory - storageService:', storageService);
        console.log('VideoUploadUseCase factory - storageService type:', typeof storageService);
        return new VideoUploadUseCase(videoRepository, storageService);
      },
      inject: [VideoRepository, 'IStorageService'],
    },
  ],
  exports: ['IVideoUploadUseCase'],
})
export class VideoModule {}
