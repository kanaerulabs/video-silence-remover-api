import { Entity, Column, PrimaryColumn, CreateDateColumn } from 'typeorm';

/**
 * VideoModel - TypeORM Entity
 *
 * ORM model for persisting Video aggregate to PostgreSQL.
 * Maps to 'videos' table with JSONB storage for silent segments.
 *
 * IMPORTANT: This is NOT a domain entity - it's a persistence model.
 * Use VideoMapper to convert between VideoModel and domain Video entity.
 */
@Entity('videos')
export class VideoModel {
  @PrimaryColumn('uuid')
  id!: string;

  @Column('varchar', { length: 255 })
  originalFilename!: string;

  @Column('varchar', { length: 10 })
  format!: string; // 'mp4' | 'mov'

  @Column('bigint')
  sizeBytes!: number;

  @Column('varchar', { length: 20 })
  status!: string; // UPLOADED, ANALYZING, TRIMMING, COMPLETED, FAILED

  @Column('integer')
  silenceThreshold!: number;

  @Column('jsonb', { default: [] })
  silentSegments!: { startTime: number; endTime: number }[];

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt!: Date;

  @Column('timestamp with time zone', { nullable: true })
  processedAt!: Date | null;

  @Column('text', { nullable: true })
  errorMessage!: string | null;

  @Column('varchar', { length: 500, nullable: true })
  storagePath!: string | null;

  @Column('varchar', { length: 500, nullable: true })
  processedStoragePath!: string | null;
}
