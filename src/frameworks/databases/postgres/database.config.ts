import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { DataSource, DataSourceOptions } from 'typeorm';
import { VideoModel } from '../../../interface-adapters/repositories/video/models/video.model';

/**
 * Database Configuration for PostgreSQL
 *
 * Provides TypeORM configuration for connecting to PostgreSQL database.
 * Configuration values loaded from environment variables.
 *
 * Connection Settings:
 * - Host: DB_HOST (default: localhost)
 * - Port: DB_PORT (default: 5432)
 * - Database: DB_DATABASE (default: video_silence_remover)
 * - SSL: DB_SSL (default: false)
 *
 * Development Features:
 * - Auto-synchronization: DB_SYNCHRONIZE (default: false in production)
 * - Query logging: DB_LOGGING (default: false in production)
 */

/**
 * Get base TypeORM configuration from environment
 */
export const getTypeOrmConfig = (): DataSourceOptions => ({
  type: 'postgres',
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  username: process.env.DB_USERNAME || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_DATABASE || 'video_silence_remover',
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,

  // Entity registration
  entities: [VideoModel],

  // Migration settings
  migrations: [
    __dirname + '/../../../interface-adapters/repositories/migrations/*.ts',
  ],

  // Development settings (NEVER use synchronize in production)
  synchronize:
    process.env.DB_SYNCHRONIZE === 'true' &&
    process.env.NODE_ENV !== 'production',
  logging:
    process.env.DB_LOGGING === 'true' || process.env.NODE_ENV === 'development',

  // Connection pool settings
  extra: {
    max: 20, // Maximum connections in pool
    connectionTimeoutMillis: 10000, // 10 seconds
    idleTimeoutMillis: 30000, // 30 seconds
  },
});

/**
 * NestJS TypeORM Module Configuration
 *
 * Used in NestJS module imports:
 * TypeOrmModule.forRoot(typeOrmModuleOptions)
 */
export const typeOrmModuleOptions: TypeOrmModuleOptions = {
  ...getTypeOrmConfig(),
  autoLoadEntities: true,
  retryAttempts: 3,
  retryDelay: 3000,
};

/**
 * TypeORM DataSource for Migrations
 *
 * Used by TypeORM CLI for running migrations:
 * npx typeorm migration:run -d src/frameworks/databases/postgres/data-source.ts
 */
export const AppDataSource = new DataSource(getTypeOrmConfig());
