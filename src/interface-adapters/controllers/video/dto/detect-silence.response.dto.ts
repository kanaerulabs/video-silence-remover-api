import { ApiProperty } from '@nestjs/swagger';

/**
 * SilentSegmentResponseDto
 *
 * Represents a detected silent segment in the response.
 */
export class SilentSegmentResponseDto {
  @ApiProperty({
    description: 'Segment start time in seconds',
    example: 12.345,
  })
  startTime!: number;

  @ApiProperty({
    description: 'Segment end time in seconds',
    example: 15.678,
  })
  endTime!: number;

  @ApiProperty({
    description: 'Segment duration in seconds',
    example: 3.333,
  })
  duration!: number;

  @ApiProperty({
    description: 'Human-readable format (MM:SS.mmm - MM:SS.mmm)',
    example: '00:12.345 - 00:15.678 (duration: 3.333s)',
  })
  humanReadable!: string;
}

/**
 * VideoMetadataResponseDto
 *
 * Video metadata included in detection response.
 */
export class VideoMetadataResponseDto {
  @ApiProperty({
    description: 'Original filename',
    example: 'my-video.mp4',
  })
  filename!: string;

  @ApiProperty({
    description: 'Video format',
    example: 'mp4',
  })
  format!: string;

  @ApiProperty({
    description: 'Video duration in seconds',
    example: 120.5,
  })
  duration!: number;

  @ApiProperty({
    description: 'File size in bytes',
    example: 52428800,
  })
  sizeBytes!: number;
}

/**
 * DetectSilenceResponseDto
 *
 * Response body for silence detection endpoint.
 */
export class DetectSilenceResponseDto {
  @ApiProperty({
    description: 'Video ID (UUID)',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  videoId!: string;

  @ApiProperty({
    description: 'Video processing status after detection',
    example: 'ANALYZING',
    enum: ['UPLOADED', 'ANALYZING', 'TRIMMING', 'COMPLETED', 'FAILED'],
  })
  status!: string;

  @ApiProperty({
    description: 'Silence threshold used for detection (in dB)',
    example: -40,
  })
  silenceThreshold!: number;

  @ApiProperty({
    description: 'Array of detected silent segments',
    type: [SilentSegmentResponseDto],
  })
  silentSegments!: SilentSegmentResponseDto[];

  @ApiProperty({
    description: 'Total duration of all silent segments (in seconds)',
    example: 15.5,
  })
  totalSilenceDuration!: number;

  @ApiProperty({
    description: 'Number of silent segments detected',
    example: 5,
  })
  silentSegmentCount!: number;

  @ApiProperty({
    description: 'Video metadata',
    type: VideoMetadataResponseDto,
  })
  videoMetadata!: VideoMetadataResponseDto;
}
