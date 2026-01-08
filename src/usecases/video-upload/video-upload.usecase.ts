import {
  IVideoUploadUseCase,
  VideoUploadInput,
  VideoUploadOutput,
  InvalidVideoFormatError,
  FileSizeExceededError,
  EmptyFileError,
  StorageUploadError,
} from './video-upload.usecase.interface';
import { IVideoRepository } from '../../domains/core/video/repositories/video.repository.interface';
import { IStorageService } from '../interfaces/storage.service.interface';
import { Video } from '../../domains/core/video/entities/video.entity';
import { VideoFormat } from '../../domains/core/video/value-objects/video-format.vo';

/**
 * VideoUploadUseCase
 *
 * Orchestrates video upload process:
 * 1. Validate video format (MP4, MOV)
 * 2. Validate file size (max 500MB, no empty files)
 * 3. Store uploaded file
 * 4. Create Video entity
 * 5. Persist to repository
 *
 * Follows Clean Architecture:
 * - Input port interface defines contract
 * - Dependencies injected via constructor
 * - Domain entities enforce business rules
 */
export class VideoUploadUseCase implements IVideoUploadUseCase {
  // Business constants
  private static readonly MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024; // 500MB
  private static readonly DEFAULT_SILENCE_THRESHOLD = -40; // dB

  constructor(
    private readonly videoRepository: IVideoRepository,
    private readonly storageService: IStorageService,
  ) {}

  /**
   * Execute video upload
   *
   * @param input - Upload request data
   * @returns Promise resolving to upload result
   * @throws InvalidVideoFormatError if format not supported
   * @throws FileSizeExceededError if file too large
   * @throws EmptyFileError if file is empty
   * @throws StorageUploadError if storage operation fails
   */
  async execute(input: VideoUploadInput): Promise<VideoUploadOutput> {
    // STEP 1: Validate format (first validation - fail fast)
    let format: VideoFormat;
    try {
      format = VideoFormat.fromMimeType(input.mimeType);
    } catch (error) {
      // VideoFormat throws generic Error, we need to throw InvalidVideoFormatError
      throw new InvalidVideoFormatError(input.mimeType);
    }

    // STEP 2: Validate file size (second validation)
    if (input.sizeBytes === 0) {
      throw new EmptyFileError();
    }

    if (input.sizeBytes > VideoUploadUseCase.MAX_FILE_SIZE_BYTES) {
      throw new FileSizeExceededError(
        input.sizeBytes,
        VideoUploadUseCase.MAX_FILE_SIZE_BYTES,
      );
    }

    // STEP 3: Create Video entity using domain factory method
    // This also validates filename length (max 255 chars) and silence threshold
    const silenceThreshold =
      input.silenceThreshold ?? VideoUploadUseCase.DEFAULT_SILENCE_THRESHOLD;

    const video = Video.create(
      input.originalFilename,
      format,
      input.sizeBytes,
      silenceThreshold,
    );

    // STEP 4: Upload file to storage
    let storagePath: string;
    try {
      storagePath = await this.storageService.upload(
        input.file,
        input.originalFilename,
      );
    } catch (error) {
      // Wrap storage errors for better error handling
      throw new StorageUploadError(error as Error);
    }

    // STEP 5: Set storage path on Video entity
    video.setStoragePath(storagePath);

    // STEP 6: Save Video entity to repository
    // Repository errors propagate naturally (no wrapping needed)
    const savedVideo = await this.videoRepository.save(video);

    // STEP 7: Return output DTO
    return {
      id: savedVideo.id,
      status: savedVideo.status,
      filename: savedVideo.originalFilename,
      format: savedVideo.format.value,
      sizeBytes: savedVideo.sizeBytes,
      storagePath: savedVideo.storagePath!,
      createdAt: savedVideo.createdAt,
    };
  }
}
