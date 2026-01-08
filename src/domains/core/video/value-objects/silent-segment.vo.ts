/**
 * SilentSegment Value Object
 *
 * Represents a continuous segment of silence detected in a video's audio track.
 * Immutable value object with start time, end time, and computed duration.
 *
 * Time values are in seconds with decimal precision (e.g., 12.345 seconds).
 */
export class SilentSegment {
  private readonly _startTime: number;
  private readonly _endTime: number;
  private readonly _duration: number;

  private constructor(startTime: number, endTime: number) {
    this._startTime = startTime;
    this._endTime = endTime;
    this._duration = endTime - startTime;
  }

  /**
   * Get segment start time in seconds
   */
  get startTime(): number {
    return this._startTime;
  }

  /**
   * Get segment end time in seconds
   */
  get endTime(): number {
    return this._endTime;
  }

  /**
   * Get computed segment duration in seconds
   */
  get duration(): number {
    return this._duration;
  }

  /**
   * Create a SilentSegment
   *
   * @param startTime - Start time in seconds (must be >= 0)
   * @param endTime - End time in seconds (must be > startTime)
   * @returns SilentSegment instance
   * @throws Error if validation fails
   */
  static create(startTime: number, endTime: number): SilentSegment {
    // Validate times
    if (startTime < 0) {
      throw new Error(`Start time cannot be negative: ${startTime}`);
    }

    if (endTime <= startTime) {
      throw new Error(
        `End time (${endTime}) must be greater than start time (${startTime})`,
      );
    }

    // Validate precision (no more than 3 decimal places)
    if (!SilentSegment.isValidPrecision(startTime)) {
      throw new Error(
        `Start time has too many decimal places: ${startTime}. Maximum 3 decimal places allowed.`,
      );
    }

    if (!SilentSegment.isValidPrecision(endTime)) {
      throw new Error(
        `End time has too many decimal places: ${endTime}. Maximum 3 decimal places allowed.`,
      );
    }

    return new SilentSegment(startTime, endTime);
  }

  /**
   * Check if a time value has valid precision (max 3 decimal places)
   */
  private static isValidPrecision(time: number): boolean {
    const decimalPart = time.toString().split('.')[1];
    return !decimalPart || decimalPart.length <= 3;
  }

  /**
   * Check if this segment overlaps with another segment
   *
   * @param other - Another SilentSegment
   * @returns true if segments overlap
   */
  overlapsWith(other: SilentSegment): boolean {
    return (
      (this._startTime <= other._startTime &&
        this._endTime > other._startTime) ||
      (other._startTime <= this._startTime && other._endTime > this._startTime)
    );
  }

  /**
   * Check if this segment is adjacent to another (no gap between them)
   *
   * @param other - Another SilentSegment
   * @returns true if segments are adjacent
   */
  isAdjacentTo(other: SilentSegment): boolean {
    return (
      Math.abs(this._endTime - other._startTime) < 0.001 ||
      Math.abs(other._endTime - this._startTime) < 0.001
    );
  }

  /**
   * Check if this segment contains a specific time point
   *
   * @param time - Time in seconds
   * @returns true if time falls within this segment
   */
  containsTime(time: number): boolean {
    return time >= this._startTime && time <= this._endTime;
  }

  /**
   * Get segment duration in milliseconds
   */
  getDurationMs(): number {
    return this._duration * 1000;
  }

  /**
   * Format segment as FFmpeg time range string
   *
   * @returns String in format "start-end" (e.g., "12.345-15.678")
   */
  toFFmpegTimeRange(): string {
    return `${this._startTime.toFixed(3)}-${this._endTime.toFixed(3)}`;
  }

  /**
   * Format segment as human-readable string
   *
   * @returns String in format "MM:SS.mmm - MM:SS.mmm (duration: X.XXXs)"
   */
  toHumanReadable(): string {
    const formatTime = (seconds: number): string => {
      const mins = Math.floor(seconds / 60);
      const secs = (seconds % 60).toFixed(3);
      return `${mins.toString().padStart(2, '0')}:${secs.padStart(6, '0')}`;
    };

    return `${formatTime(this._startTime)} - ${formatTime(this._endTime)} (duration: ${this._duration.toFixed(3)}s)`;
  }

  /**
   * Compare with another SilentSegment
   */
  equals(other: SilentSegment): boolean {
    return (
      Math.abs(this._startTime - other._startTime) < 0.001 &&
      Math.abs(this._endTime - other._endTime) < 0.001
    );
  }

  /**
   * String representation
   */
  toString(): string {
    return `SilentSegment(${this._startTime}s - ${this._endTime}s, duration: ${this._duration}s)`;
  }
}
