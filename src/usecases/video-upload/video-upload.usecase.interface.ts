/**
 * VideoUpload Use Case Input Port
 *
 * Defines the interface for uploading and validating video files.
 * This use case handles:
 * - File format validation (MP4, MOV)
 * - File size validation (max 500MB)
 * - Storage of uploaded files
 * - Creation of Video entity
 *
 * INPUT PORT (Hexagonal Architecture)
 * - Called by controller layer
 * - Implemented by use case layer
 */

/**
 * Input DTO for video upload
 */
export interface VideoUploadInput {
  /**
   * File data buffer
   */
  file: Buffer;

  /**
   * Original filename from client
   */
  originalFilename: string;

  /**
   * MIME type (e.g., 'video/mp4', 'video/quicktime')
   */
  mimeType: string;

  /**
   * File size in bytes
   */
  sizeBytes: number;

  /**
   * Optional silence threshold in dB (default: -40)
   */
  silenceThreshold?: number;
}

/**
 * Output DTO for video upload
 */
export interface VideoUploadOutput {
  /**
   * Generated video ID
   */
  id: string;

  /**
   * Processing status
   */
  status: string;

  /**
   * Original filename
   */
  filename: string;

  /**
   * Video format (mp4 or mov)
   */
  format: string;

  /**
   * File size in bytes
   */
  sizeBytes: number;

  /**
   * Storage path where file was saved
   */
  storagePath: string;

  /**
   * Timestamp when video was uploaded
   */
  createdAt: Date;
}

/**
 * Custom error for invalid video format
 */
export class InvalidVideoFormatError extends Error {
  constructor(mimeType: string) {
    super(
      `Invalid video format: ${mimeType}. Only MP4 and MOV formats are supported.`,
    );
    this.name = 'InvalidVideoFormatError';
  }
}

/**
 * Custom error for file size exceeding limit
 */
export class FileSizeExceededError extends Error {
  constructor(sizeBytes: number, maxSizeBytes: number) {
    const sizeMB = (sizeBytes / (1024 * 1024)).toFixed(2);
    const maxSizeMB = (maxSizeBytes / (1024 * 1024)).toFixed(2);
    super(
      `File size ${sizeMB}MB exceeds maximum allowed size of ${maxSizeMB}MB.`,
    );
    this.name = 'FileSizeExceededError';
  }
}

/**
 * Custom error for empty file
 */
export class EmptyFileError extends Error {
  constructor() {
    super('Cannot upload empty file. File size must be greater than 0 bytes.');
    this.name = 'EmptyFileError';
  }
}

/**
 * Custom error for storage failures
 */
export class StorageUploadError extends Error {
  public readonly originalError: Error;

  constructor(originalError: Error) {
    super(`Failed to upload file to storage: ${originalError.message}`);
    this.name = 'StorageUploadError';
    this.originalError = originalError;
  }
}

/**
 * Use Case Interface
 *
 * INPUT PORT - Defines contract for video upload use case
 */
export interface IVideoUploadUseCase {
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
  execute(input: VideoUploadInput): Promise<VideoUploadOutput>;
}
