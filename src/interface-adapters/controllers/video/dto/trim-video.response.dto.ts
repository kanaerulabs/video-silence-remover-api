import { ApiProperty } from '@nestjs/swagger';

/**
 * VideoMetadataDto
 *
 * Video metadata included in trimming response.
 */
export class VideoMetadataDto {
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
    description: 'File size in bytes',
    example: 52428800,
  })
  sizeBytes!: number;
}

/**
 * TrimVideoResponseDto
 *
 * Response body for video trimming endpoint.
 * Maps from VideoTrimmingOutput use case interface.
 */
export class TrimVideoResponseDto {
  @ApiProperty({
    description: 'Video ID (UUID)',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  videoId!: string;

  @ApiProperty({
    description: 'Video processing status after trimming',
    example: 'COMPLETED',
    enum: ['UPLOADED', 'ANALYZING', 'TRIMMING', 'COMPLETED', 'FAILED'],
  })
  status!: string;

  @ApiProperty({
    description: 'Number of silent segments removed from video',
    example: 5,
  })
  segmentsRemoved!: number;

  @ApiProperty({
    description: 'Total duration removed from video (in seconds)',
    example: 15.5,
  })
  durationRemoved!: number;

  @ApiProperty({
    description: 'Original video duration before trimming (in seconds)',
    example: 120.5,
  })
  originalDuration!: number;

  @ApiProperty({
    description: 'Processed video duration after trimming (in seconds)',
    example: 105.0,
  })
  processedDuration!: number;

  @ApiProperty({
    description: 'Percentage of video duration removed',
    example: 12.86,
  })
  percentageRemoved!: number;

  @ApiProperty({
    description: 'Storage path for processed video',
    example: 'videos/550e8400-e29b-41d4-a716-446655440000-trimmed.mp4',
  })
  processedStoragePath!: string;

  @ApiProperty({
    description: 'Video metadata',
    type: VideoMetadataDto,
  })
  videoMetadata!: VideoMetadataDto;
}
