/**
 * PostgreSQL Database Module Exports
 *
 * Centralized exports for database configuration and setup.
 */

// Database configuration
export {
  getTypeOrmConfig,
  typeOrmModuleOptions,
  AppDataSource,
} from './database.config';

// Data source utilities
export {
  AppDataSource as DataSource,
  initializeDataSource,
  closeDataSource,
} from './data-source';
