/**
 * VideoFormat Value Object
 *
 * Represents supported video file formats for the silence removal service.
 * Immutable value object that validates format and provides factory methods.
 *
 * Supported formats:
 * - MP4 (MPEG-4 Part 14)
 * - MOV (QuickTime Movie)
 */
export class VideoFormat {
  private readonly _value: 'mp4' | 'mov';

  private constructor(value: 'mp4' | 'mov') {
    this._value = value;
  }

  /**
   * Get the format value
   */
  get value(): 'mp4' | 'mov' {
    return this._value;
  }

  /**
   * Create VideoFormat from MIME type
   *
   * @param mimeType - MIME type string (e.g., 'video/mp4', 'video/quicktime')
   * @returns VideoFormat instance
   * @throws Error if MIME type is not supported
   */
  static fromMimeType(mimeType: string): VideoFormat {
    const normalized = mimeType.toLowerCase().trim();

    switch (normalized) {
      case 'video/mp4':
      case 'video/mpeg4':
        return new VideoFormat('mp4');

      case 'video/quicktime':
      case 'video/x-quicktime':
        return new VideoFormat('mov');

      default:
        throw new Error(
          `Unsupported video MIME type: ${mimeType}. Supported types: video/mp4, video/quicktime`,
        );
    }
  }

  /**
   * Create VideoFormat from file extension
   *
   * @param extension - File extension (with or without leading dot)
   * @returns VideoFormat instance
   * @throws Error if extension is not supported
   */
  static fromExtension(extension: string): VideoFormat {
    const normalized = extension.toLowerCase().replace(/^\./, '');

    switch (normalized) {
      case 'mp4':
        return new VideoFormat('mp4');

      case 'mov':
        return new VideoFormat('mov');

      default:
        throw new Error(
          `Unsupported video extension: ${extension}. Supported extensions: .mp4, .mov`,
        );
    }
  }

  /**
   * Create VideoFormat directly from value
   *
   * @param value - Format value ('mp4' or 'mov')
   * @returns VideoFormat instance
   */
  static create(value: 'mp4' | 'mov'): VideoFormat {
    return new VideoFormat(value);
  }

  /**
   * Get MIME type for this format
   */
  toMimeType(): string {
    switch (this._value) {
      case 'mp4':
        return 'video/mp4';
      case 'mov':
        return 'video/quicktime';
    }
  }

  /**
   * Get file extension for this format (without leading dot)
   */
  toExtension(): string {
    return this._value;
  }

  /**
   * Check if format is MP4
   */
  isMp4(): boolean {
    return this._value === 'mp4';
  }

  /**
   * Check if format is MOV
   */
  isMov(): boolean {
    return this._value === 'mov';
  }

  /**
   * Compare with another VideoFormat
   */
  equals(other: VideoFormat): boolean {
    return this._value === other._value;
  }

  /**
   * String representation
   */
  toString(): string {
    return this._value.toUpperCase();
  }
}
