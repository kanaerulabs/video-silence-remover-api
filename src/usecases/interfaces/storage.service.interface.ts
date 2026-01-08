/**
 * IStorageService
 *
 * Output port interface for file storage operations.
 * Defines contract for uploading, downloading, and managing video files.
 *
 * This is an OUTPUT PORT (driven adapter interface) - it defines what
 * the use case layer needs from external storage systems.
 *
 * Implementation resides in interface-adapters layer (services).
 */
export interface IStorageService {
  /**
   * Upload file to storage
   *
   * @param file - File buffer
   * @param filename - Desired filename (should include extension)
   * @returns Promise resolving to storage path
   */
  upload(file: Buffer, filename: string): Promise<string>;

  /**
   * Download file from storage
   *
   * @param path - Storage path
   * @returns Promise resolving to file buffer
   * @throws Error if file not found
   */
  download(path: string): Promise<Buffer>;

  /**
   * Delete file from storage
   *
   * @param path - Storage path
   * @returns Promise resolving when deletion is complete
   */
  delete(path: string): Promise<void>;

  /**
   * Get full storage path for a filename
   *
   * @param filename - Filename
   * @returns Full storage path
   */
  getPath(filename: string): string;

  /**
   * Check if file exists in storage
   *
   * @param path - Storage path
   * @returns Promise resolving to true if file exists
   */
  exists(path: string): Promise<boolean>;

  /**
   * Get file size in bytes
   *
   * @param path - Storage path
   * @returns Promise resolving to file size
   * @throws Error if file not found
   */
  getFileSize(path: string): Promise<number>;

  /**
   * Copy file to new location
   *
   * @param sourcePath - Source storage path
   * @param destinationPath - Destination storage path
   * @returns Promise resolving when copy is complete
   */
  copy(sourcePath: string, destinationPath: string): Promise<void>;

  /**
   * Move file to new location
   *
   * @param sourcePath - Source storage path
   * @param destinationPath - Destination storage path
   * @returns Promise resolving when move is complete
   */
  move(sourcePath: string, destinationPath: string): Promise<void>;

  /**
   * Get readable stream for file
   *
   * @param path - Storage path
   * @returns Readable stream for the file
   * @throws Error if file not found
   */
  getFileStream(path: string): import('stream').Readable;
}
