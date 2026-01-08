import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
  PayloadTooLargeException,
  Inject,
  HttpCode,
  HttpStatus,
  Body,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiConsumes,
  ApiBody,
} from '@nestjs/swagger';
import { IVideoUploadUseCase } from '../../../usecases/video-upload/video-upload.usecase.interface';
import {
  InvalidVideoFormatError,
  FileSizeExceededError,
  EmptyFileError,
  StorageUploadError,
} from '../../../usecases/video-upload/video-upload.usecase.interface';
import { UploadVideoRequestDto } from './dto/upload-video.request.dto';
import { UploadVideoResponseDto } from './dto/upload-video.response.dto';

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
      throw new BadRequestException(error.message);
    }

    // File too large → 413 Payload Too Large
    if (error instanceof FileSizeExceededError) {
      throw new PayloadTooLargeException(error.message);
    }

    // Empty file → 400 Bad Request
    if (error instanceof EmptyFileError) {
      throw new BadRequestException(error.message);
    }

    // Storage error → 500 Internal Server Error
    if (error instanceof StorageUploadError) {
      console.error('Storage upload error:', error.message, error.originalError);
      throw new BadRequestException(
        `Failed to upload file to storage: ${error.originalError?.message || error.message}`,
      );
    }

    // Unknown error → 500 Internal Server Error
    console.error('Unexpected error during video upload:', error);
    throw new BadRequestException(
      error.message || 'An unexpected error occurred during video upload.',
    );
  }
}
