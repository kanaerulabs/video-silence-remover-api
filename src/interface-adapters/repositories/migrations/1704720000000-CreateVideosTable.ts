import { MigrationInterface, QueryRunner, Table, TableIndex } from 'typeorm';

/**
 * CreateVideosTable Migration
 *
 * Creates the 'videos' table with all necessary columns and indexes
 * for storing video processing metadata and state.
 *
 * Schema Design:
 * - UUID primary key for video identification
 * - JSONB storage for silent segments array (efficient querying)
 * - Timestamp columns with timezone support
 * - Indexes on status and createdAt for common query patterns
 *
 * Run: npx typeorm migration:run -d src/frameworks/databases/postgres/data-source.ts
 * Revert: npx typeorm migration:revert -d src/frameworks/databases/postgres/data-source.ts
 */
export class CreateVideosTable1704720000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Create videos table
    await queryRunner.createTable(
      new Table({
        name: 'videos',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            comment: 'Unique identifier for video',
          },
          {
            name: 'originalFilename',
            type: 'varchar',
            length: '255',
            isNullable: false,
            comment: 'Original filename of uploaded video',
          },
          {
            name: 'format',
            type: 'varchar',
            length: '10',
            isNullable: false,
            comment: 'Video format (mp4 or mov)',
          },
          {
            name: 'sizeBytes',
            type: 'bigint',
            isNullable: false,
            comment: 'File size in bytes',
          },
          {
            name: 'status',
            type: 'varchar',
            length: '20',
            isNullable: false,
            default: "'UPLOADED'",
            comment:
              'Processing status: UPLOADED, ANALYZING, TRIMMING, COMPLETED, FAILED',
          },
          {
            name: 'silenceThreshold',
            type: 'integer',
            isNullable: false,
            default: '-40',
            comment: 'Silence detection threshold in dB',
          },
          {
            name: 'silentSegments',
            type: 'jsonb',
            isNullable: false,
            default: "'[]'",
            comment: 'Array of detected silent segments [{startTime, endTime}]',
          },
          {
            name: 'createdAt',
            type: 'timestamp with time zone',
            isNullable: false,
            default: 'CURRENT_TIMESTAMP',
            comment: 'Video upload timestamp',
          },
          {
            name: 'processedAt',
            type: 'timestamp with time zone',
            isNullable: true,
            comment: 'Processing completion timestamp',
          },
          {
            name: 'errorMessage',
            type: 'text',
            isNullable: true,
            comment: 'Error message if processing failed',
          },
          {
            name: 'storagePath',
            type: 'varchar',
            length: '500',
            isNullable: true,
            comment: 'Storage path for original video file',
          },
          {
            name: 'processedStoragePath',
            type: 'varchar',
            length: '500',
            isNullable: true,
            comment: 'Storage path for processed video file',
          },
        ],
      }),
      true,
    );

    // Create index on status for findByStatus queries
    await queryRunner.createIndex(
      'videos',
      new TableIndex({
        name: 'IDX_videos_status',
        columnNames: ['status'],
      }),
    );

    // Create index on createdAt for date range queries
    await queryRunner.createIndex(
      'videos',
      new TableIndex({
        name: 'IDX_videos_createdAt',
        columnNames: ['createdAt'],
      }),
    );

    // Create composite index for status + createdAt queries
    await queryRunner.createIndex(
      'videos',
      new TableIndex({
        name: 'IDX_videos_status_createdAt',
        columnNames: ['status', 'createdAt'],
      }),
    );

    // Create GIN index on JSONB column for efficient segment queries
    await queryRunner.query(
      `CREATE INDEX "IDX_videos_silentSegments" ON "videos" USING GIN ("silentSegments")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop indexes first
    await queryRunner.dropIndex('videos', 'IDX_videos_silentSegments');
    await queryRunner.dropIndex('videos', 'IDX_videos_status_createdAt');
    await queryRunner.dropIndex('videos', 'IDX_videos_createdAt');
    await queryRunner.dropIndex('videos', 'IDX_videos_status');

    // Drop table
    await queryRunner.dropTable('videos', true);
  }
}
