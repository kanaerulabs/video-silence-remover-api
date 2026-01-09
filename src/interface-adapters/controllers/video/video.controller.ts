import {
  Controller,
  Post,
  Get,
  Param,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
  PayloadTooLargeException,
  NotFoundException,
  InternalServerErrorException,
  Inject,
  HttpCode,
  HttpStatus,
  Body,
  Header,
  StreamableFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiConsumes,
  ApiBody,
  ApiParam,
  ApiProduces,
} from '@nestjs/swagger';
import { IVideoUploadUseCase } from '../../../usecases/video-upload/video-upload.usecase.interface';
import {
  InvalidVideoFormatError,
  FileSizeExceededError,
  EmptyFileError,
  StorageUploadError,
} from '../../../usecases/video-upload/video-upload.usecase.interface';
import {
  ISilenceDetectionUseCase,
  VideoNotFoundError,
  VideoNotReadyError,
  SilenceDetectionError,
  VideoFileNotAccessibleError,
} from '../../../usecases/silence-detection/silence-detection.usecase.interface';
import { IVideoTrimmingUseCase } from '../../../usecases/video-trimming/video-trimming.usecase.interface';
import {
  VideoNotFoundError as VideoNotFoundForTrimmingError,
  VideoNotReadyForTrimmingError,
  NoSilentSegmentsError,
  VideoTrimmingError,
} from '../../../usecases/video-trimming/video-trimming.input-port';
import { UploadVideoRequestDto } from './dto/upload-video.request.dto';
import { UploadVideoResponseDto } from './dto/upload-video.response.dto';
import { DetectSilenceRequestDto } from './dto/detect-silence.request.dto';
import { DetectSilenceResponseDto } from './dto/detect-silence.response.dto';
import { TrimVideoResponseDto } from './dto/trim-video.response.dto';
import { IVideoRepository } from '../../../domains/core/video/repositories/video.repository.interface';
import { IStorageService } from '../../../usecases/interfaces/storage.service.interface';
import { VideoStatus } from '../../../domains/core/video/enums/video-status.enum';

/**
 * Video Controller
 *
 * Handles HTTP requests for video upload and processing.
 * Follows Clean Architecture pattern:
 * - Controller (this layer) - HTTP handling, validation, DTO mapping
 * - Use Case layer - Business logic
 * - Domain layer - Business rules and entities
 */
@ApiTags('videos')
@Controller('api/videos')
export class VideoController {
  constructor(
    @Inject('IVideoUploadUseCase')
    private readonly videoUploadUseCase: IVideoUploadUseCase,
    @Inject('ISilenceDetectionUseCase')
    private readonly silenceDetectionUseCase: ISilenceDetectionUseCase,
    @Inject('IVideoTrimmingUseCase')
    private readonly videoTrimmingUseCase: IVideoTrimmingUseCase,
    @Inject('IVideoRepository')
    private readonly videoRepository: IVideoRepository,
    @Inject('IStorageService')
    private readonly storageService: IStorageService,
  ) {}

  /**
   * POST /api/videos/process
   *
   * Upload a video file for silence detection and removal.
   *
   * Request:
   * - Content-Type: multipart/form-data
   * - Body: file (video/mp4 or video/quicktime, max 500MB)
   *
   * Response:
   * - 201: Video uploaded successfully, returns video metadata
   * - 400: Invalid video format or empty file
   * - 413: File size exceeds 500MB limit
   * - 500: Storage or internal server error
   */
  @Post('process')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Upload video for silence removal processing',
    description:
      'Upload a video file (MP4 or MOV) to detect and remove silent segments. Maximum file size is 500MB.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: UploadVideoRequestDto })
  @ApiResponse({
    status: 201,
    description: 'Video uploaded successfully and queued for processing',
    type: UploadVideoResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid video format (only MP4 and MOV supported) or empty file',
    schema: {
      example: {
        statusCode: 400,
        message:
          'Invalid video format: video/avi. Only MP4 and MOV formats are supported.',
        error: 'Bad Request',
      },
    },
  })
  @ApiResponse({
    status: 413,
    description: 'File size exceeds maximum allowed size of 500MB',
    schema: {
      example: {
        statusCode: 413,
        message: 'File size 600.00MB exceeds maximum allowed size of 500.00MB.',
        error: 'Payload Too Large',
      },
    },
  })
  @ApiResponse({
    status: 500,
    description: 'Internal server error or storage failure',
    schema: {
      example: {
        statusCode: 500,
        message: 'Failed to upload file to storage',
        error: 'Internal Server Error',
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 500 * 1024 * 1024, // 500MB in bytes
      },
      fileFilter: (req, file, callback) => {
        // Validate MIME type
        const allowedMimeTypes = ['video/mp4', 'video/quicktime'];
        if (allowedMimeTypes.includes(file.mimetype)) {
          callback(null, true);
        } else {
          callback(
            new BadRequestException(
              `Invalid video format: ${file.mimetype}. Only MP4 and MOV formats are supported.`,
            ),
            false,
          );
        }
      },
    }),
  )
  async uploadVideo(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: { silenceThreshold?: string },
  ): Promise<UploadVideoResponseDto> {
    // Validate file was uploaded
    if (!file) {
      throw new BadRequestException(
        'No file uploaded. Please provide a video file.',
      );
    }

    try {
      // Parse optional silence threshold
      const silenceThreshold = body.silenceThreshold
        ? parseFloat(body.silenceThreshold)
        : undefined;

      // Call use case
      const result = await this.videoUploadUseCase.execute({
        file: file.buffer,
        originalFilename: file.originalname,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        silenceThreshold,
      });

      // Map use case output to response DTO
      return this.toResponseDto(result);
    } catch (error) {
      // Map domain errors to HTTP exceptions
      this.handleError(error);
    }
  }

  /**
   * Map use case output to HTTP response DTO
   */
  private toResponseDto(output: any): UploadVideoResponseDto {
    return {
      id: output.id,
      status: output.status,
      filename: output.filename,
      format: output.format,
      sizeBytes: output.sizeBytes,
      storagePath: output.storagePath,
      createdAt: output.createdAt,
    };
  }

  /**
   * Map domain errors to HTTP exceptions
   *
   * This enforces Clean Architecture:
   * - Domain errors are defined in use case layer
   * - Controller maps them to HTTP status codes
   * - No HTTP knowledge leaks into domain/use case layers
   */
  private handleError(error: any): never {
    // Invalid format error → 400 Bad Request
    if (error instanceof InvalidVideoFormatError) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Invalid Video Format',
        message: error.message,
        hint: 'Only MP4 (.mp4) and MOV (.mov) video formats are supported.',
      });
    }

    // File too large → 413 Payload Too Large
    if (error instanceof FileSizeExceededError) {
      throw new PayloadTooLargeException({
        statusCode: 413,
        error: 'File Too Large',
        message: error.message,
        hint: 'Maximum file size is 500MB. Please compress your video or split it into smaller parts.',
      });
    }

    // Empty file → 400 Bad Request
    if (error instanceof EmptyFileError) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Empty File',
        message: error.message,
        hint: 'The uploaded file has no content. Please select a valid video file.',
      });
    }

    // Storage error → 500 Internal Server Error
    if (error instanceof StorageUploadError) {
      const originalMessage =
        error.originalError?.message || 'Unknown storage error';
      console.error(
        'Storage upload error:',
        error.message,
        error.originalError,
      );
      throw new BadRequestException({
        statusCode: 500,
        error: 'Storage Upload Failed',
        message: `Failed to save video file: ${originalMessage}`,
        hint: 'This is a server-side issue. Please try again or contact support if the problem persists.',
      });
    }

    // Unknown error → 500 Internal Server Error
    console.error('Unexpected error during video upload:', error);
    throw new BadRequestException({
      statusCode: 500,
      error: 'Upload Failed',
      message:
        error.message || 'An unexpected error occurred during video upload.',
      hint: 'Please check your file and try again. If the problem persists, contact support.',
    });
  }

  /**
   * POST /api/videos/:id/detect-silence
   *
   * Detect silent segments in an uploaded video's audio track.
   *
   * Request:
   * - Path param: id (video UUID)
   * - Body: optional silenceThreshold and minSilenceDuration
   *
   * Response:
   * - 200: Silence detection completed, returns detected segments
   * - 400: Video not in correct state for detection
   * - 404: Video not found
   * - 500: FFmpeg processing error
   */
  @Post(':id/detect-silence')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Detect silent segments in video',
    description:
      'Analyze the audio track of an uploaded video to detect silent segments. Returns timestamps and duration of each silent segment.',
  })
  @ApiParam({
    name: 'id',
    description: 'Video UUID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiBody({ type: DetectSilenceRequestDto, required: false })
  @ApiResponse({
    status: 200,
    description: 'Silence detection completed successfully',
    type: DetectSilenceResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Video is not in correct state (must be UPLOADED)',
    schema: {
      example: {
        statusCode: 400,
        error: 'Video Not Ready',
        message:
          'Video is not ready for silence detection. Current status: ANALYZING. Expected: UPLOADED',
        hint: 'Wait for previous processing to complete or upload a new video.',
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Video not found',
    schema: {
      example: {
        statusCode: 404,
        error: 'Video Not Found',
        message: 'Video not found: 550e8400-e29b-41d4-a716-446655440000',
        hint: 'Please verify the video ID and ensure the video has been uploaded.',
      },
    },
  })
  @ApiResponse({
    status: 500,
    description: 'FFmpeg processing error',
    schema: {
      example: {
        statusCode: 500,
        error: 'Silence Detection Failed',
        message: 'Failed to detect silence in video',
        hint: 'The video file may be corrupted or incompatible. Try re-uploading.',
      },
    },
  })
  async detectSilence(
    @Param('id') videoId: string,
    @Body() body: DetectSilenceRequestDto,
  ): Promise<DetectSilenceResponseDto> {
    try {
      const result = await this.silenceDetectionUseCase.execute({
        videoId,
        silenceThreshold: body.silenceThreshold,
        minSilenceDuration: body.minSilenceDuration,
      });

      return result;
    } catch (error) {
      this.handleSilenceDetectionError(error);
    }
  }

  /**
   * Map silence detection errors to HTTP exceptions
   */
  private handleSilenceDetectionError(error: any): never {
    // Video not found → 404 Not Found
    if (error instanceof VideoNotFoundError) {
      throw new NotFoundException({
        statusCode: 404,
        error: 'Video Not Found',
        message: error.message,
        hint: 'Please verify the video ID and ensure the video has been uploaded.',
      });
    }

    // Handle repository/database errors (e.g., invalid UUID format)
    if (
      error.message &&
      (error.message.includes('Failed to find video') ||
        error.message.includes('invalid input syntax for type uuid'))
    ) {
      throw new NotFoundException({
        statusCode: 404,
        error: 'Video Not Found',
        message: `Video not found`,
        hint: 'Please verify the video ID and ensure the video has been uploaded.',
      });
    }

    // Video not ready → 400 Bad Request
    if (error instanceof VideoNotReadyError) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Video Not Ready',
        message: error.message,
        hint: 'Wait for previous processing to complete or upload a new video.',
      });
    }

    // Video file not accessible → 500 Internal Server Error
    if (error instanceof VideoFileNotAccessibleError) {
      console.error('Video file not accessible:', error.message);
      throw new InternalServerErrorException({
        statusCode: 500,
        error: 'Video File Not Accessible',
        message: error.message,
        hint: 'The video file may have been deleted. Please re-upload the video.',
      });
    }

    // Silence detection error → 500 Internal Server Error
    if (error instanceof SilenceDetectionError) {
      console.error(
        'Silence detection error:',
        error.message,
        error.originalError,
      );
      throw new InternalServerErrorException({
        statusCode: 500,
        error: 'Silence Detection Failed',
        message: error.message,
        hint: 'The video file may be corrupted or incompatible. Try re-uploading.',
      });
    }

    // Unknown error → 500 Internal Server Error
    console.error('Unexpected error during silence detection:', error);
    throw new InternalServerErrorException({
      statusCode: 500,
      error: 'Detection Failed',
      message:
        error.message ||
        'An unexpected error occurred during silence detection.',
      hint: 'Please try again. If the problem persists, contact support.',
    });
  }

  /**
   * POST /api/videos/:id/trim
   *
   * Trim video by removing detected silent segments.
   *
   * Request:
   * - Path param: id (video UUID)
   *
   * Response:
   * - 200: Video trimmed successfully, returns processed video metadata
   * - 400: Video not ready for trimming or no silent segments
   * - 404: Video not found
   * - 500: Video file not accessible or trimming failed
   */
  @Post(':id/trim')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Trim video by removing silent segments',
    description:
      'Remove all detected silent segments from the video. Video must be in ANALYZING status with detected segments.',
  })
  @ApiParam({
    name: 'id',
    description: 'Video UUID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'Video trimmed successfully',
    type: TrimVideoResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Video is not ready for trimming or has no silent segments to remove',
    schema: {
      example: {
        statusCode: 400,
        error: 'Video Not Ready',
        message:
          'Video 550e8400-e29b-41d4-a716-446655440000 is not ready for trimming. Current status: UPLOADED. Expected: ANALYZING',
        hint: 'Run silence detection first to detect segments to remove.',
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Video not found',
    schema: {
      example: {
        statusCode: 404,
        error: 'Video Not Found',
        message: 'Video not found: 550e8400-e29b-41d4-a716-446655440000',
        hint: 'Please verify the video ID and ensure the video has been uploaded.',
      },
    },
  })
  @ApiResponse({
    status: 500,
    description: 'Video file not accessible or trimming failed',
    schema: {
      example: {
        statusCode: 500,
        error: 'Video Trimming Failed',
        message: 'Failed to trim video',
        hint: 'The video file may be corrupted. Try re-uploading the video.',
      },
    },
  })
  async trimVideo(@Param('id') videoId: string): Promise<TrimVideoResponseDto> {
    try {
      const result = await this.videoTrimmingUseCase.execute({ videoId });
      return result;
    } catch (error) {
      this.handleVideoTrimmingError(error);
    }
  }

  /**
   * Map video trimming errors to HTTP exceptions
   */
  private handleVideoTrimmingError(error: any): never {
    // Video not found → 404 Not Found
    if (error instanceof VideoNotFoundForTrimmingError) {
      throw new NotFoundException({
        statusCode: 404,
        error: 'Video Not Found',
        message: error.message,
        hint: 'Please verify the video ID and ensure the video has been uploaded.',
      });
    }

    // Handle repository/database errors (e.g., invalid UUID format)
    if (
      error.message &&
      (error.message.includes('Failed to find video') ||
        error.message.includes('invalid input syntax for type uuid'))
    ) {
      throw new NotFoundException({
        statusCode: 404,
        error: 'Video Not Found',
        message: `Video not found`,
        hint: 'Please verify the video ID and ensure the video has been uploaded.',
      });
    }

    // Video not ready for trimming → 400 Bad Request
    if (error instanceof VideoNotReadyForTrimmingError) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Video Not Ready',
        message: error.message,
        hint: 'Run silence detection first to detect segments to remove.',
      });
    }

    // No silent segments → 400 Bad Request
    if (error instanceof NoSilentSegmentsError) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'No Silent Segments',
        message: error.message,
        hint: 'Run silence detection first to detect segments to remove.',
      });
    }

    // Video trimming error → 500 Internal Server Error
    if (error instanceof VideoTrimmingError) {
      console.error('Video trimming error:', error.message);
      throw new InternalServerErrorException({
        statusCode: 500,
        error: 'Video Trimming Failed',
        message: error.message,
        hint: 'The video file may be corrupted. Try re-uploading the video.',
      });
    }

    // Unknown error → 500 Internal Server Error
    console.error('Unexpected error during video trimming:', error);
    throw new InternalServerErrorException({
      statusCode: 500,
      error: 'Trimming Failed',
      message:
        error.message || 'An unexpected error occurred during video trimming.',
      hint: 'Please try again. If the problem persists, contact support.',
    });
  }

  /**
   * GET /api/videos/:id/download
   *
   * Download processed video file.
   *
   * Request:
   * - Path param: id (video UUID)
   *
   * Response:
   * - 200: Video file streamed as attachment
   * - 400: Video not in COMPLETED status
   * - 404: Video not found
   * - 500: File access error
   */
  @Get(':id/download')
  @HttpCode(HttpStatus.OK)
  @ApiProduces('video/mp4', 'video/quicktime')
  @ApiOperation({
    operationId: 'VideoController_downloadVideo',
    summary: 'Download processed video',
    description:
      'Download the processed video file with silent segments removed. Video must be in COMPLETED status.',
  })
  @ApiParam({
    name: 'id',
    description: 'Video UUID',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiResponse({
    status: 200,
    description: 'Video file streamed successfully',
    content: {
      'video/mp4': {
        schema: {
          type: 'string',
          format: 'binary',
        },
      },
      'video/quicktime': {
        schema: {
          type: 'string',
          format: 'binary',
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Video is not in COMPLETED status',
    schema: {
      example: {
        statusCode: 400,
        error: 'Video Not Ready',
        message:
          'Video is not ready for download. Current status: ANALYZING. Expected: COMPLETED',
        hint: 'Wait for video processing to complete before downloading.',
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Video not found',
    schema: {
      example: {
        statusCode: 404,
        error: 'Video Not Found',
        message: 'Video not found: 550e8400-e29b-41d4-a716-446655440000',
        hint: 'Please verify the video ID and ensure the video has been uploaded.',
      },
    },
  })
  @ApiResponse({
    status: 500,
    description: 'File access error',
    schema: {
      example: {
        statusCode: 500,
        error: 'File Access Error',
        message: 'Failed to access processed video file',
        hint: 'The file may have been deleted. Please contact support.',
      },
    },
  })
  @Header('Content-Type', 'application/octet-stream')
  async downloadVideo(
    @Param('id') videoId: string,
  ): Promise<StreamableFile> {
    try {
      // Find video by ID
      let video;
      try {
        video = await this.videoRepository.findById(videoId);
      } catch (repoError) {
        // Handle invalid UUID format or database errors as 404
        throw new NotFoundException({
          statusCode: 404,
          error: 'Video Not Found',
          message: `Video not found: ${videoId}`,
          hint: 'Please verify the video ID and ensure the video has been uploaded.',
        });
      }

      // Check if video exists
      if (!video) {
        throw new NotFoundException({
          statusCode: 404,
          error: 'Video Not Found',
          message: `Video not found: ${videoId}`,
          hint: 'Please verify the video ID and ensure the video has been uploaded.',
        });
      }

      // Check if video is completed
      if (video.status !== VideoStatus.COMPLETED) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Video Not Ready',
          message: `Video is not ready for download. Current status: ${video.status}. Expected: COMPLETED`,
          hint: 'Wait for video processing to complete before downloading.',
        });
      }

      // Check if processedStoragePath exists
      if (!video.processedStoragePath) {
        throw new InternalServerErrorException({
          statusCode: 500,
          error: 'File Not Found',
          message: 'Processed video file path not found',
          hint: 'The video may not have been processed correctly. Please contact support.',
        });
      }

      // Get file stream from storage service - verify file exists first
      let fileStream;
      try {
        fileStream = this.storageService.getFileStream(
          video.processedStoragePath,
        );
      } catch (streamError) {
        throw new InternalServerErrorException({
          statusCode: 500,
          error: 'File Access Error',
          message: 'Failed to access processed video file',
          hint: 'The file may have been deleted. Please contact support.',
        });
      }

      // Determine Content-Type based on video format
      const contentType =
        video.format.value === 'mp4' ? 'video/mp4' : 'video/quicktime';

      // Return streamable file with proper headers
      return new StreamableFile(fileStream, {
        type: contentType,
        disposition: `attachment; filename="processed_${video.originalFilename}"`,
      });
    } catch (error) {
      // If error is already an HTTP exception, rethrow it
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException ||
        error instanceof InternalServerErrorException
      ) {
        throw error;
      }

      // Handle file access errors
      console.error('Error accessing video file:', error);
      throw new InternalServerErrorException({
        statusCode: 500,
        error: 'File Access Error',
        message: 'Failed to access processed video file',
        hint: 'The file may have been deleted. Please contact support.',
      });
    }
  }
}
