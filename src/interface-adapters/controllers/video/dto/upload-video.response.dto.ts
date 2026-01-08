import { ApiProperty } from '@nestjs/swagger';

/**
 * Response DTO for video upload endpoint
 *
 * Returns metadata about the uploaded video and its processing status.
 */
export class UploadVideoResponseDto {
  @ApiProperty({
    description: 'Unique video identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  id!: string;

  @ApiProperty({
    description: 'Current processing status',
    example: 'pending',
    enum: ['pending', 'processing', 'completed', 'failed'],
  })
  status!: string;

  @ApiProperty({
    description: 'Original filename',
    example: 'my-video.mp4',
  })
  filename!: string;

  @ApiProperty({
    description: 'Video format',
    example: 'mp4',
    enum: ['mp4', 'mov'],
  })
  format!: string;

  @ApiProperty({
    description: 'File size in bytes',
    example: 10485760,
  })
  sizeBytes!: number;

  @ApiProperty({
    description: 'Storage path where video is saved',
    example: '/uploads/videos/123e4567-e89b-12d3-a456-426614174000.mp4',
  })
  storagePath!: string;

  @ApiProperty({
    description: 'Upload timestamp',
    example: '2025-01-08T19:00:00.000Z',
  })
  createdAt!: Date;
}
