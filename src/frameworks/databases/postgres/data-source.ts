import { DataSource } from 'typeorm';
import { getTypeOrmConfig } from './database.config';

/**
 * TypeORM DataSource Instance
 *
 * Singleton data source for database operations and migrations.
 * This file is used by TypeORM CLI commands for migration management.
 *
 * Usage:
 * - Generate migration: npx typeorm migration:generate -d src/frameworks/databases/postgres/data-source.ts src/interface-adapters/repositories/migrations/CreateVideosTable
 * - Run migrations: npx typeorm migration:run -d src/frameworks/databases/postgres/data-source.ts
 * - Revert migration: npx typeorm migration:revert -d src/frameworks/databases/postgres/data-source.ts
 */
export const AppDataSource = new DataSource(getTypeOrmConfig());

/**
 * Initialize data source connection
 *
 * Call this before running manual operations outside NestJS context.
 * NestJS automatically initializes the connection via TypeOrmModule.
 */
export const initializeDataSource = async (): Promise<DataSource> => {
  if (!AppDataSource.isInitialized) {
    await AppDataSource.initialize();
    console.log('✅ Database connection established');
  }
  return AppDataSource;
};

/**
 * Close data source connection
 *
 * Clean shutdown of database connection pool.
 */
export const closeDataSource = async (): Promise<void> => {
  if (AppDataSource.isInitialized) {
    await AppDataSource.destroy();
    console.log('✅ Database connection closed');
  }
};
