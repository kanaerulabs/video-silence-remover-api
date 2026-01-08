import { ApiProperty } from '@nestjs/swagger';

/**
 * Request DTO for video upload endpoint
 *
 * Note: File validation is handled by Multer FileInterceptor
 * in the controller, not by class-validator decorators.
 */
export class UploadVideoRequestDto {
  @ApiProperty({
    type: 'string',
    format: 'binary',
    description: 'Video file (MP4 or MOV, max 500MB)',
    required: true,
  })
  file!: Express.Multer.File;

  @ApiProperty({
    type: 'number',
    description:
      'Optional silence threshold in dB (default: -40). Lower values detect more silence.',
    required: false,
    example: -40,
    minimum: -60,
    maximum: -20,
  })
  silenceThreshold?: number;
}
