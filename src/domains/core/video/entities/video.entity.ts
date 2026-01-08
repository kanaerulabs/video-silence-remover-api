import { randomUUID } from 'crypto';
import { VideoFormat } from '../value-objects/video-format.vo';
import { VideoStatus } from '../enums/video-status.enum';
import { SilentSegment } from '../value-objects/silent-segment.vo';

/**
 * Video Entity
 *
 * Core aggregate root representing a video being processed for silence removal.
 * Encapsulates video metadata, processing state, and business rules.
 *
 * Factory Methods:
 * - create(): Create new video with auto-generated ID
 * - load(): Reconstruct video from persistence
 */
export class Video {
  // Private fields (encapsulation)
  private _id!: string;
  private _originalFilename!: string;
  private _format!: VideoFormat;
  private _sizeBytes!: number;
  private _status!: VideoStatus;
  private _silenceThreshold!: number;
  private _silentSegments!: SilentSegment[];
  private _createdAt!: Date;
  private _processedAt?: Date;
  private _errorMessage?: string;
  private _storagePath?: string;
  private _processedStoragePath?: string;

  // Business constants
  static readonly DEFAULT_SILENCE_THRESHOLD = -40; // dB
  static readonly MIN_SILENCE_THRESHOLD = -60; // dB
  static readonly MAX_SILENCE_THRESHOLD = -20; // dB
  static readonly MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024; // 500MB

  /**
   * Private constructor - use factory methods
   */
  private constructor() {
    this._silentSegments = [];
  }

  // ==================== FACTORY METHODS ====================

  /**
   * Create new Video entity with auto-generated ID
   *
   * @param originalFilename - Original filename of uploaded video
   * @param format - Video format (MP4 or MOV)
   * @param sizeBytes - File size in bytes
   * @param silenceThreshold - Silence detection threshold in dB (default: -40)
   * @returns New Video instance
   * @throws Error if validation fails
   */
  static create(
    originalFilename: string,
    format: VideoFormat,
    sizeBytes: number,
    silenceThreshold: number = Video.DEFAULT_SILENCE_THRESHOLD,
  ): Video {
    const instance = new Video();
    instance._id = randomUUID();
    instance._originalFilename = originalFilename;
    instance._format = format;
    instance._sizeBytes = sizeBytes;
    instance._status = VideoStatus.UPLOADED;
    instance._silenceThreshold = silenceThreshold;
    instance._createdAt = new Date();
    instance._silentSegments = [];

    instance._validate();
    return instance;
  }

  /**
   * Reconstruct Video entity from persistence
   *
   * @param id - Existing video ID
   * @param originalFilename - Original filename
   * @param format - Video format
   * @param sizeBytes - File size in bytes
   * @param status - Processing status
   * @param silenceThreshold - Silence threshold
   * @param createdAt - Creation timestamp
   * @param processedAt - Processing completion timestamp (optional)
   * @param errorMessage - Error message if failed (optional)
   * @param storagePath - Storage path for original video (optional)
   * @param processedStoragePath - Storage path for processed video (optional)
   * @param silentSegments - Detected silent segments (optional)
   * @returns Reconstructed Video instance
   */
  static load(
    id: string,
    originalFilename: string,
    format: VideoFormat,
    sizeBytes: number,
    status: VideoStatus,
    silenceThreshold: number,
    createdAt: Date,
    processedAt?: Date,
    errorMessage?: string,
    storagePath?: string,
    processedStoragePath?: string,
    silentSegments: SilentSegment[] = [],
  ): Video {
    const instance = new Video();
    instance._id = id;
    instance._originalFilename = originalFilename;
    instance._format = format;
    instance._sizeBytes = sizeBytes;
    instance._status = status;
    instance._silenceThreshold = silenceThreshold;
    instance._createdAt = createdAt;
    instance._processedAt = processedAt;
    instance._errorMessage = errorMessage;
    instance._storagePath = storagePath;
    instance._processedStoragePath = processedStoragePath;
    instance._silentSegments = silentSegments;

    instance._validate();
    return instance;
  }

  // ==================== PROPERTIES (READ-ONLY) ====================

  get id(): string {
    return this._id;
  }

  get originalFilename(): string {
    return this._originalFilename;
  }

  get format(): VideoFormat {
    return this._format;
  }

  get sizeBytes(): number {
    return this._sizeBytes;
  }

  get status(): VideoStatus {
    return this._status;
  }

  get silenceThreshold(): number {
    return this._silenceThreshold;
  }

  get silentSegments(): ReadonlyArray<SilentSegment> {
    return this._silentSegments;
  }

  get createdAt(): Date {
    return this._createdAt;
  }

  get processedAt(): Date | undefined {
    return this._processedAt;
  }

  get errorMessage(): string | undefined {
    return this._errorMessage;
  }

  get storagePath(): string | undefined {
    return this._storagePath;
  }

  get processedStoragePath(): string | undefined {
    return this._processedStoragePath;
  }

  // ==================== BUSINESS LOGIC (RICH BEHAVIOR) ====================

  /**
   * Check if video is within size limits
   */
  isWithinSizeLimit(): boolean {
    return this._sizeBytes <= Video.MAX_FILE_SIZE_BYTES;
  }

  /**
   * Check if video has been processed successfully
   */
  isProcessed(): boolean {
    return this._status === VideoStatus.COMPLETED;
  }

  /**
   * Check if video processing failed
   */
  hasFailed(): boolean {
    return this._status === VideoStatus.FAILED;
  }

  /**
   * Check if video is currently being processed
   */
  isProcessing(): boolean {
    return (
      this._status === VideoStatus.ANALYZING ||
      this._status === VideoStatus.TRIMMING
    );
  }

  /**
   * Check if video can be deleted
   * Videos can be deleted if processing is complete or failed
   */
  canBeDeleted(): boolean {
    return this.isProcessed() || this.hasFailed();
  }

  /**
   * Get total duration of silent segments
   */
  getTotalSilenceDuration(): number {
    return this._silentSegments.reduce(
      (total, segment) => total + segment.duration,
      0,
    );
  }

  /**
   * Get count of silent segments
   */
  getSilentSegmentCount(): number {
    return this._silentSegments.length;
  }

  /**
   * Check if video has silent segments detected
   */
  hasSilentSegments(): boolean {
    return this._silentSegments.length > 0;
  }

  /**
   * Calculate file size in megabytes
   */
  getSizeMB(): number {
    return this._sizeBytes / (1024 * 1024);
  }

  /**
   * Get processing duration in milliseconds (if completed or failed)
   */
  getProcessingDuration(): number | null {
    if (!this._processedAt) {
      return null;
    }
    return this._processedAt.getTime() - this._createdAt.getTime();
  }

  // ==================== STATE TRANSITIONS ====================

  /**
   * Mark video as analyzing (silence detection phase)
   */
  markAsAnalyzing(): void {
    if (this._status !== VideoStatus.UPLOADED) {
      throw new Error(
        `Cannot start analyzing from status: ${this._status}. Must be UPLOADED.`,
      );
    }
    this._status = VideoStatus.ANALYZING;
  }

  /**
   * Set storage path for original video
   */
  setStoragePath(path: string): void {
    if (!path || path.trim() === '') {
      throw new Error('Storage path cannot be empty');
    }
    this._storagePath = path;
  }

  /**
   * Record detected silent segments
   *
   * @param segments - Array of detected silent segments
   * @throws Error if not in ANALYZING status
   */
  recordSilentSegments(segments: SilentSegment[]): void {
    if (this._status !== VideoStatus.ANALYZING) {
      throw new Error(
        `Cannot record segments in status: ${this._status}. Must be ANALYZING.`,
      );
    }

    // Validate segments don't overlap
    for (let i = 0; i < segments.length; i++) {
      for (let j = i + 1; j < segments.length; j++) {
        if (segments[i].overlapsWith(segments[j])) {
          throw new Error(
            `Silent segments overlap: ${segments[i]} and ${segments[j]}`,
          );
        }
      }
    }

    this._silentSegments = [...segments];
  }

  /**
   * Mark video as trimming (segment removal phase)
   */
  markAsTrimming(): void {
    if (this._status !== VideoStatus.ANALYZING) {
      throw new Error(
        `Cannot start trimming from status: ${this._status}. Must be ANALYZING.`,
      );
    }
    this._status = VideoStatus.TRIMMING;
  }

  /**
   * Mark video processing as completed
   *
   * @param processedStoragePath - Storage path for processed video
   */
  markAsCompleted(processedStoragePath: string): void {
    if (this._status !== VideoStatus.TRIMMING) {
      throw new Error(
        `Cannot mark as completed from status: ${this._status}. Must be TRIMMING.`,
      );
    }

    if (!processedStoragePath || processedStoragePath.trim() === '') {
      throw new Error('Processed storage path cannot be empty');
    }

    this._status = VideoStatus.COMPLETED;
    this._processedStoragePath = processedStoragePath;
    this._processedAt = new Date();
    this._errorMessage = undefined;
  }

  /**
   * Mark video processing as failed
   *
   * @param errorMessage - Error description
   */
  markAsFailed(errorMessage: string): void {
    if (this.isProcessed()) {
      throw new Error('Cannot mark completed video as failed');
    }

    if (!errorMessage || errorMessage.trim() === '') {
      throw new Error('Error message cannot be empty');
    }

    this._status = VideoStatus.FAILED;
    this._errorMessage = errorMessage;
    this._processedAt = new Date();
  }

  // ==================== VALIDATION ====================

  /**
   * Validate entity invariants
   * @throws Error if validation fails
   */
  private _validate(): void {
    // Validate ID
    if (!this._id || this._id.trim() === '') {
      throw new Error('Video ID cannot be empty');
    }

    // Validate filename
    if (!this._originalFilename || this._originalFilename.trim() === '') {
      throw new Error('Original filename cannot be empty');
    }

    // Validate filename length
    if (this._originalFilename.length > 255) {
      throw new Error(
        `Filename too long: ${this._originalFilename.length} characters. Maximum 255 allowed.`,
      );
    }

    // Validate format
    if (!this._format) {
      throw new Error('Video format is required');
    }

    // Validate file size
    if (this._sizeBytes <= 0) {
      throw new Error(`File size must be positive: ${this._sizeBytes}`);
    }

    if (this._sizeBytes > Video.MAX_FILE_SIZE_BYTES) {
      throw new Error(
        `File size exceeds maximum: ${this.getSizeMB()}MB. Maximum ${Video.MAX_FILE_SIZE_BYTES / (1024 * 1024)}MB allowed.`,
      );
    }

    // Validate silence threshold
    if (
      this._silenceThreshold < Video.MIN_SILENCE_THRESHOLD ||
      this._silenceThreshold > Video.MAX_SILENCE_THRESHOLD
    ) {
      throw new Error(
        `Silence threshold must be between ${Video.MIN_SILENCE_THRESHOLD}dB and ${Video.MAX_SILENCE_THRESHOLD}dB. Got: ${this._silenceThreshold}dB`,
      );
    }

    // Validate dates
    if (
      !(this._createdAt instanceof Date) ||
      isNaN(this._createdAt.getTime())
    ) {
      throw new Error('Invalid creation date');
    }

    if (
      this._processedAt &&
      (!(this._processedAt instanceof Date) ||
        isNaN(this._processedAt.getTime()))
    ) {
      throw new Error('Invalid processed date');
    }

    // Validate processed date is after created date
    if (this._processedAt && this._processedAt < this._createdAt) {
      throw new Error('Processed date cannot be before creation date');
    }

    // Validate state consistency
    if (this._status === VideoStatus.COMPLETED && !this._processedStoragePath) {
      throw new Error('Completed videos must have processed storage path');
    }

    if (this._status === VideoStatus.FAILED && !this._errorMessage) {
      throw new Error('Failed videos must have error message');
    }
  }

  /**
   * Convert entity to plain object (for persistence)
   */
  toJSON() {
    return {
      id: this._id,
      originalFilename: this._originalFilename,
      format: this._format.value,
      sizeBytes: this._sizeBytes,
      status: this._status,
      silenceThreshold: this._silenceThreshold,
      silentSegments: this._silentSegments.map((segment) => ({
        startTime: segment.startTime,
        endTime: segment.endTime,
      })),
      createdAt: this._createdAt.toISOString(),
      processedAt: this._processedAt?.toISOString(),
      errorMessage: this._errorMessage,
      storagePath: this._storagePath,
      processedStoragePath: this._processedStoragePath,
    };
  }
}
