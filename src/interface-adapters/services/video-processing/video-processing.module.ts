import { Module } from '@nestjs/common';
import { FFmpegVideoProcessingService } from './ffmpeg-video-processing.service';

/**
 * VideoProcessingModule
 *
 * Provides video processing services using FFmpeg.
 * Exports IVideoProcessingService for use in other modules.
 *
 * Services:
 * - FFmpegVideoProcessingService: Concrete implementation using FFmpeg
 * - IVideoProcessingService: Interface token for dependency injection
 */
@Module({
  providers: [
    FFmpegVideoProcessingService,
    {
      provide: 'IVideoProcessingService',
      useExisting: FFmpegVideoProcessingService,
    },
  ],
  exports: ['IVideoProcessingService', FFmpegVideoProcessingService],
})
export class VideoProcessingModule {}
