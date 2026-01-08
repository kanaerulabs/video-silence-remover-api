import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsNumber, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * DetectSilenceRequestDto
 *
 * Request body for silence detection endpoint.
 * Optional parameters override video's stored settings.
 */
export class DetectSilenceRequestDto {
  @ApiPropertyOptional({
    description:
      'Silence threshold in dB. More negative = quieter sounds detected as silence. Overrides video stored threshold.',
    example: -40,
    minimum: -60,
    maximum: -20,
    default: 'Uses video stored threshold (default -40)',
  })
  @IsOptional()
  @IsNumber()
  @Min(-60, { message: 'Silence threshold must be at least -60 dB' })
  @Max(-20, { message: 'Silence threshold must be at most -20 dB' })
  @Type(() => Number)
  silenceThreshold?: number;

  @ApiPropertyOptional({
    description:
      'Minimum silence duration in seconds. Silence shorter than this is ignored.',
    example: 0.5,
    minimum: 0.1,
    maximum: 10,
    default: 0.5,
  })
  @IsOptional()
  @IsNumber()
  @Min(0.1, { message: 'Minimum silence duration must be at least 0.1 seconds' })
  @Max(10, { message: 'Minimum silence duration must be at most 10 seconds' })
  @Type(() => Number)
  minSilenceDuration?: number;
}
