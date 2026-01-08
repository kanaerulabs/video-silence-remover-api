import { Readable } from 'stream';
import { IStorageService } from '../../../src/usecases/interfaces/storage.service.interface';

/**
 * MockStorageService
 *
 * In-memory mock implementation of IStorageService for unit testing.
 * Simulates file storage operations without actual filesystem access.
 */
export class MockStorageService implements IStorageService {
  private storage: Map<string, Buffer> = new Map();

  async upload(file: Buffer, filename: string): Promise<string> {
    const path = `/uploads/${filename}`;
    this.storage.set(path, file);
    return path;
  }

  async download(path: string): Promise<Buffer> {
    const file = this.storage.get(path);
    if (!file) {
      throw new Error(`File not found: ${path}`);
    }
    return file;
  }

  async delete(path: string): Promise<void> {
    this.storage.delete(path);
  }

  getPath(path: string): string {
    // If it's already a full path, return as-is
    // Otherwise, prepend /uploads/
    return path.startsWith('/') ? path : `/uploads/${path}`;
  }

  async exists(path: string): Promise<boolean> {
    return this.storage.has(path);
  }

  async getFileSize(path: string): Promise<number> {
    const file = this.storage.get(path);
    if (!file) {
      throw new Error(`File not found: ${path}`);
    }
    return file.length;
  }

  async copy(sourcePath: string, destinationPath: string): Promise<void> {
    const file = this.storage.get(sourcePath);
    if (!file) {
      throw new Error(`Source file not found: ${sourcePath}`);
    }
    this.storage.set(destinationPath, file);
  }

  async move(sourcePath: string, destinationPath: string): Promise<void> {
    const file = this.storage.get(sourcePath);
    if (!file) {
      throw new Error(`Source file not found: ${sourcePath}`);
    }
    this.storage.set(destinationPath, file);
    this.storage.delete(sourcePath);
  }

  getFileStream(path: string): Readable {
    const file = this.storage.get(path);
    if (!file) {
      throw new Error(`File not found: ${path}`);
    }
    return Readable.from(file);
  }

  /**
   * Test helper: Reset state between tests
   */
  reset(): void {
    this.storage.clear();
  }

  /**
   * Test helper: Add file to storage
   */
  addFile(path: string, content: Buffer): void {
    this.storage.set(path, content);
  }
}
