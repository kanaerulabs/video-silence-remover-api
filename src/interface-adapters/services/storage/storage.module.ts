import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LocalStorageService } from './local-storage.service';

/**
 * StorageModule
 *
 * Provides storage service implementation for file operations.
 * Configures storage path from environment variables.
 *
 * Configuration:
 * - UPLOAD_DIR: Base directory for uploaded files (default: ./uploads)
 * - PROCESSED_DIR: Directory for processed files (default: ./processed)
 */
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: 'STORAGE_PATH',
      useFactory: (configService: ConfigService) => {
        return configService.get<string>('UPLOAD_DIR', './uploads');
      },
      inject: [ConfigService],
    },
    LocalStorageService,
    {
      provide: 'IStorageService',
      useExisting: LocalStorageService,
    },
  ],
  exports: [LocalStorageService, 'IStorageService'],
})
export class StorageModule {}
