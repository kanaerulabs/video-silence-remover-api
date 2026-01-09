import { Injectable, Inject } from '@nestjs/common';
import { promises as fs, createReadStream, existsSync } from 'fs';
import * as path from 'path';
import { Readable } from 'stream';
import { v4 as uuidv4 } from 'uuid';
import { IStorageService } from '../../../usecases/interfaces/storage.service.interface';

/**
 * LocalStorageService
 *
 * Local filesystem implementation of IStorageService.
 * Stores files in configurable base directory with unique filenames.
 *
 * Features:
 * - Unique filename generation (UUID prefix)
 * - Automatic directory creation
 * - File operations with proper error handling
 * - Support for uploads and processed directories
 *
 * Configuration:
 * - STORAGE_PATH: Base directory for file storage (default: ./uploads)
 */
@Injectable()
export class LocalStorageService implements IStorageService {
  private readonly basePath: string;

  constructor(@Inject('STORAGE_PATH') basePath?: string) {
    this.basePath = basePath || path.join(process.cwd(), 'uploads');
  }

  /**
   * Upload file to storage
   *
   * @param file - File buffer to upload
   * @param filename - Desired filename (with extension)
   * @returns Promise resolving to relative storage path
   */
  async upload(file: Buffer, filename: string): Promise<string> {
    // Ensure base directory exists
    await this.ensureDirectoryExists(this.basePath);

    // Generate unique filename with UUID prefix
    const uniqueFilename = this.generateUniqueFilename(filename);
    const fullPath = path.join(this.basePath, uniqueFilename);

    try {
      // Write file to disk
      await fs.writeFile(fullPath, file);

      // Return relative path (just the filename)
      return uniqueFilename;
    } catch (error) {
      throw new Error(
        `Failed to upload file ${filename}: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Download file from storage
   *
   * @param filePath - Relative storage path
   * @returns Promise resolving to file buffer
   * @throws Error if file not found or read fails
   */
  async download(filePath: string): Promise<Buffer> {
    const fullPath = this.getFullPath(filePath);

    try {
      const fileBuffer = await fs.readFile(fullPath);
      return fileBuffer;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new Error(`File not found: ${filePath}`);
      }
      throw new Error(
        `Failed to download file ${filePath}: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Delete file from storage
   *
   * @param filePath - Relative storage path
   * @returns Promise resolving when deletion is complete
   * @throws Error if file not found or deletion fails
   */
  async delete(filePath: string): Promise<void> {
    const fullPath = this.getFullPath(filePath);

    try {
      await fs.unlink(fullPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new Error(`File not found: ${filePath}`);
      }
      throw new Error(
        `Failed to delete file ${filePath}: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Get full storage path for a filename
   *
   * @param filename - Filename or relative path
   * @returns Full absolute path
   */
  getPath(filename: string): string {
    return this.getFullPath(filename);
  }

  /**
   * Check if file exists in storage
   *
   * @param filePath - Relative storage path
   * @returns Promise resolving to true if file exists
   */
  async exists(filePath: string): Promise<boolean> {
    const fullPath = this.getFullPath(filePath);

    try {
      await fs.access(fullPath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get file size in bytes
   *
   * @param filePath - Relative storage path
   * @returns Promise resolving to file size
   * @throws Error if file not found
   */
  async getFileSize(filePath: string): Promise<number> {
    const fullPath = this.getFullPath(filePath);

    try {
      const stats = await fs.stat(fullPath);
      return stats.size;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new Error(`File not found: ${filePath}`);
      }
      throw new Error(
        `Failed to get file size for ${filePath}: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Copy file to new location
   *
   * @param sourcePath - Source relative storage path
   * @param destinationPath - Destination relative storage path
   * @returns Promise resolving when copy is complete
   * @throws Error if source not found or copy fails
   */
  async copy(sourcePath: string, destinationPath: string): Promise<void> {
    const fullSourcePath = this.getFullPath(sourcePath);
    const fullDestinationPath = this.getFullPath(destinationPath);

    try {
      // Ensure destination directory exists
      const destinationDir = path.dirname(fullDestinationPath);
      await this.ensureDirectoryExists(destinationDir);

      // Copy file
      await fs.copyFile(fullSourcePath, fullDestinationPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new Error(`Source file not found: ${sourcePath}`);
      }
      throw new Error(
        `Failed to copy file from ${sourcePath} to ${destinationPath}: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Move file to new location
   *
   * @param sourcePath - Source relative storage path
   * @param destinationPath - Destination relative storage path
   * @returns Promise resolving when move is complete
   * @throws Error if source not found or move fails
   */
  async move(sourcePath: string, destinationPath: string): Promise<void> {
    const fullSourcePath = this.getFullPath(sourcePath);
    const fullDestinationPath = this.getFullPath(destinationPath);

    try {
      // Ensure destination directory exists
      const destinationDir = path.dirname(fullDestinationPath);
      await this.ensureDirectoryExists(destinationDir);

      // Move file (rename is atomic on same filesystem)
      await fs.rename(fullSourcePath, fullDestinationPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new Error(`Source file not found: ${sourcePath}`);
      }

      // If rename fails across filesystems, fall back to copy + delete
      if ((error as NodeJS.ErrnoException).code === 'EXDEV') {
        await this.copy(sourcePath, destinationPath);
        await this.delete(sourcePath);
        return;
      }

      throw new Error(
        `Failed to move file from ${sourcePath} to ${destinationPath}: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Generate unique filename with UUID prefix
   *
   * @param originalFilename - Original filename
   * @returns Unique filename: {uuid}_{original}
   */
  private generateUniqueFilename(originalFilename: string): string {
    const uuid = uuidv4();
    const sanitizedFilename = this.sanitizeFilename(originalFilename);
    return `${uuid}_${sanitizedFilename}`;
  }

  /**
   * Sanitize filename to prevent path traversal
   *
   * @param filename - Filename to sanitize
   * @returns Sanitized filename
   */
  private sanitizeFilename(filename: string): string {
    // Remove any path separators and keep only the filename
    return path.basename(filename);
  }

  /**
   * Get full absolute path from relative path
   *
   * @param relativePath - Relative path or filename
   * @returns Full absolute path
   */
  private getFullPath(relativePath: string): string {
    // Sanitize to prevent path traversal
    const sanitizedPath = path
      .normalize(relativePath)
      .replace(/^(\.\.[\/\\])+/, '');
    return path.join(this.basePath, sanitizedPath);
  }

  /**
   * Get readable stream for file
   *
   * @param filePath - Relative storage path
   * @returns Readable stream for the file
   * @throws Error if file not found
   */
  getFileStream(filePath: string): Readable {
    const fullPath = this.getFullPath(filePath);
    // Check if file exists before creating stream
    if (!existsSync(fullPath)) {
      throw new Error(`File not found: ${filePath}`);
    }
    return createReadStream(fullPath);
  }

  /**
   * Ensure directory exists, create if not
   *
   * @param directoryPath - Directory path
   */
  private async ensureDirectoryExists(directoryPath: string): Promise<void> {
    try {
      await fs.mkdir(directoryPath, { recursive: true });
    } catch (error) {
      throw new Error(
        `Failed to create directory ${directoryPath}: ${(error as Error).message}`,
      );
    }
  }
}
