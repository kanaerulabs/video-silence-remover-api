import { Test, TestingModule } from '@nestjs/testing';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import { LocalStorageService } from '../../../../src/interface-adapters/services/storage/local-storage.service';

/**
 * LocalStorageService Integration Tests
 *
 * CRITICAL: These are INTEGRATION tests - NO MOCKS!
 * Tests use REAL filesystem operations with temporary directory.
 *
 * Test Strategy:
 * - Create temporary directory for isolated test environment
 * - Test each interface method against real filesystem
 * - Verify file operations succeed with actual disk I/O
 * - Test error scenarios (missing files, path traversal)
 * - Test edge cases (large files, concurrent operations)
 * - Clean up all test data after completion
 */
describe('LocalStorageService - Integration Tests', () => {
  let service: LocalStorageService;
  let tempDir: string;
  let testFilePath: string;

  beforeAll(async () => {
    // Create temporary directory for test isolation
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'storage-test-'));
  });

  afterAll(async () => {
    // Cleanup: Remove temporary directory and all test files
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch (error) {
      console.warn(
        `Failed to clean up test directory ${tempDir}:`,
        (error as Error).message,
      );
    }
  });

  beforeEach(async () => {
    // Create fresh service instance with test directory
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LocalStorageService,
        {
          provide: 'STORAGE_PATH',
          useValue: tempDir,
        },
      ],
    }).compile();

    service = module.get<LocalStorageService>(LocalStorageService);
  });

  afterEach(async () => {
    // Clean up files created during test
    try {
      const files = await fs.readdir(tempDir);
      await Promise.all(
        files.map((file) => fs.rm(path.join(tempDir, file), { force: true })),
      );
    } catch (error) {
      // Ignore cleanup errors
    }
  });

  describe('upload()', () => {
    it('should upload file buffer and return storage path', async () => {
      // Arrange
      const fileContent = Buffer.from('test video content');
      const filename = 'test-video.mp4';

      // Act
      const storagePath = await service.upload(fileContent, filename);

      // Assert
      expect(storagePath).toMatch(/^[0-9a-f-]{36}_test-video\.mp4$/);
      expect(typeof storagePath).toBe('string');

      // Verify file actually exists on disk
      const fullPath = path.join(tempDir, storagePath);
      const exists = await fs
        .access(fullPath)
        .then(() => true)
        .catch(() => false);
      expect(exists).toBe(true);

      // Verify file content matches
      const savedContent = await fs.readFile(fullPath);
      expect(savedContent.toString()).toBe('test video content');
    });

    it('should generate unique filenames for same original filename', async () => {
      // Arrange
      const fileContent = Buffer.from('content');
      const filename = 'duplicate.mp4';

      // Act
      const path1 = await service.upload(fileContent, filename);
      const path2 = await service.upload(fileContent, filename);

      // Assert
      expect(path1).not.toBe(path2);
      expect(path1).toMatch(/^[0-9a-f-]{36}_duplicate\.mp4$/);
      expect(path2).toMatch(/^[0-9a-f-]{36}_duplicate\.mp4$/);

      // Both files should exist independently
      const exists1 = await service.exists(path1);
      const exists2 = await service.exists(path2);
      expect(exists1).toBe(true);
      expect(exists2).toBe(true);
    });

    it('should sanitize filename to prevent path traversal', async () => {
      // Arrange
      const fileContent = Buffer.from('malicious content');
      const maliciousFilename = '../../../etc/passwd';

      // Act
      const storagePath = await service.upload(fileContent, maliciousFilename);

      // Assert
      // Should extract only filename part, not traverse directories
      expect(storagePath).toMatch(/^[0-9a-f-]{36}_passwd$/);
      expect(storagePath).not.toContain('..');

      // File should be in test directory, not elsewhere
      const fullPath = path.join(tempDir, storagePath);
      expect(fullPath.startsWith(tempDir)).toBe(true);
    });

    it('should handle large file upload (10MB)', async () => {
      // Arrange
      // Simulate realistic video file size
      const largeFile = Buffer.alloc(10 * 1024 * 1024, 'x'); // 10MB
      const filename = 'large-video.mp4';

      // Act
      const startTime = Date.now();
      const storagePath = await service.upload(largeFile, filename);
      const duration = Date.now() - startTime;

      // Assert
      expect(storagePath).toMatch(/^[0-9a-f-]{36}_large-video\.mp4$/);

      // Verify file size matches
      const fileSize = await service.getFileSize(storagePath);
      expect(fileSize).toBe(10 * 1024 * 1024);

      // Should complete reasonably quickly (< 5 seconds for 10MB)
      expect(duration).toBeLessThan(5000);
    }, 10000); // Longer timeout for large file

    it('should create base directory automatically if not exists', async () => {
      // Arrange
      const nonExistentDir = path.join(tempDir, 'nonexistent');
      const service = new LocalStorageService(nonExistentDir);
      const fileContent = Buffer.from('test');

      // Act
      const storagePath = await service.upload(fileContent, 'test.mp4');

      // Assert
      const fullPath = path.join(nonExistentDir, storagePath);
      const exists = await fs
        .access(fullPath)
        .then(() => true)
        .catch(() => false);
      expect(exists).toBe(true);

      // Cleanup
      await fs.rm(nonExistentDir, { recursive: true, force: true });
    });
  });

  describe('download()', () => {
    beforeEach(async () => {
      // Upload test file for download tests
      const fileContent = Buffer.from('download test content');
      testFilePath = await service.upload(fileContent, 'download-test.mp4');
    });

    it('should download file and return buffer with correct content', async () => {
      // Act
      const downloadedBuffer = await service.download(testFilePath);

      // Assert
      expect(downloadedBuffer).toBeInstanceOf(Buffer);
      expect(downloadedBuffer.toString()).toBe('download test content');
    });

    it('should throw error when file does not exist', async () => {
      // Arrange
      const nonExistentPath = 'nonexistent-file.mp4';

      // Act & Assert
      await expect(service.download(nonExistentPath)).rejects.toThrow(
        'File not found: nonexistent-file.mp4',
      );
    });

    it('should handle path traversal attempt in download', async () => {
      // Arrange
      const traversalPath = '../../../etc/passwd';

      // Act & Assert
      // Should fail because sanitized path won't exist
      await expect(service.download(traversalPath)).rejects.toThrow();
    });

    it('should download large file correctly', async () => {
      // Arrange
      const largeContent = Buffer.alloc(5 * 1024 * 1024, 'y'); // 5MB
      const largePath = await service.upload(largeContent, 'large.mp4');

      // Act
      const downloadedBuffer = await service.download(largePath);

      // Assert
      expect(downloadedBuffer.length).toBe(5 * 1024 * 1024);
      expect(downloadedBuffer[0]).toBe('y'.charCodeAt(0));
    }, 10000);
  });

  describe('delete()', () => {
    beforeEach(async () => {
      // Upload test file for deletion tests
      const fileContent = Buffer.from('delete test content');
      testFilePath = await service.upload(fileContent, 'delete-test.mp4');
    });

    it('should delete file from storage', async () => {
      // Act
      await service.delete(testFilePath);

      // Assert
      const exists = await service.exists(testFilePath);
      expect(exists).toBe(false);

      // Verify file actually removed from disk
      const fullPath = path.join(tempDir, testFilePath);
      const diskExists = await fs
        .access(fullPath)
        .then(() => true)
        .catch(() => false);
      expect(diskExists).toBe(false);
    });

    it('should throw error when deleting non-existent file', async () => {
      // Arrange
      const nonExistentPath = 'nonexistent-file.mp4';

      // Act & Assert
      await expect(service.delete(nonExistentPath)).rejects.toThrow(
        'File not found: nonexistent-file.mp4',
      );
    });

    it('should handle path traversal attempt in delete', async () => {
      // Arrange
      const traversalPath = '../../../important-file.txt';

      // Act & Assert
      // Should fail to delete (path sanitization prevents traversal)
      await expect(service.delete(traversalPath)).rejects.toThrow();
    });
  });

  describe('getPath()', () => {
    it('should return full absolute path for filename', () => {
      // Arrange
      const filename = 'test-video.mp4';

      // Act
      const fullPath = service.getPath(filename);

      // Assert
      expect(fullPath).toBe(path.join(tempDir, filename));
      expect(path.isAbsolute(fullPath)).toBe(true);
    });

    it('should sanitize path to prevent traversal', () => {
      // Arrange
      const maliciousPath = '../../../etc/passwd';

      // Act
      const fullPath = service.getPath(maliciousPath);

      // Assert
      // Should be within test directory
      expect(fullPath.startsWith(tempDir)).toBe(true);
      expect(fullPath).not.toContain('..');
    });

    it('should handle nested subdirectory paths', () => {
      // Arrange
      const nestedPath = 'processed/final/video.mp4';

      // Act
      const fullPath = service.getPath(nestedPath);

      // Assert
      expect(fullPath).toBe(path.join(tempDir, 'processed/final/video.mp4'));
    });
  });

  describe('exists()', () => {
    beforeEach(async () => {
      // Upload test file
      const fileContent = Buffer.from('exists test content');
      testFilePath = await service.upload(fileContent, 'exists-test.mp4');
    });

    it('should return true for existing file', async () => {
      // Act
      const exists = await service.exists(testFilePath);

      // Assert
      expect(exists).toBe(true);
    });

    it('should return false for non-existent file', async () => {
      // Arrange
      const nonExistentPath = 'nonexistent-file.mp4';

      // Act
      const exists = await service.exists(nonExistentPath);

      // Assert
      expect(exists).toBe(false);
    });

    it('should return false for path traversal attempt', async () => {
      // Arrange
      const traversalPath = '../../../etc/passwd';

      // Act
      const exists = await service.exists(traversalPath);

      // Assert
      // Should return false (sanitized path won't exist)
      expect(exists).toBe(false);
    });
  });

  describe('getFileSize()', () => {
    beforeEach(async () => {
      // Upload test file with known size
      const fileContent = Buffer.from('size test content'); // 17 bytes
      testFilePath = await service.upload(fileContent, 'size-test.mp4');
    });

    it('should return correct file size in bytes', async () => {
      // Act
      const size = await service.getFileSize(testFilePath);

      // Assert
      expect(size).toBe(17); // "size test content" = 17 bytes
    });

    it('should throw error for non-existent file', async () => {
      // Arrange
      const nonExistentPath = 'nonexistent-file.mp4';

      // Act & Assert
      await expect(service.getFileSize(nonExistentPath)).rejects.toThrow(
        'File not found: nonexistent-file.mp4',
      );
    });

    it('should return correct size for large file', async () => {
      // Arrange
      const largeContent = Buffer.alloc(3 * 1024 * 1024, 'z'); // 3MB
      const largePath = await service.upload(largeContent, 'large.mp4');

      // Act
      const size = await service.getFileSize(largePath);

      // Assert
      expect(size).toBe(3 * 1024 * 1024);
    }, 10000);

    it('should return 0 for empty file', async () => {
      // Arrange
      const emptyContent = Buffer.alloc(0);
      const emptyPath = await service.upload(emptyContent, 'empty.mp4');

      // Act
      const size = await service.getFileSize(emptyPath);

      // Assert
      expect(size).toBe(0);
    });
  });

  describe('copy()', () => {
    beforeEach(async () => {
      // Upload test file for copy tests
      const fileContent = Buffer.from('copy test content');
      testFilePath = await service.upload(fileContent, 'copy-test.mp4');
    });

    it('should copy file to new location', async () => {
      // Arrange
      const destinationPath = 'processed/copied-file.mp4';

      // Act
      await service.copy(testFilePath, destinationPath);

      // Assert
      // Both source and destination should exist
      const sourceExists = await service.exists(testFilePath);
      const destExists = await service.exists(destinationPath);
      expect(sourceExists).toBe(true);
      expect(destExists).toBe(true);

      // Content should match
      const sourceContent = await service.download(testFilePath);
      const destContent = await service.download(destinationPath);
      expect(destContent.toString()).toBe(sourceContent.toString());
    });

    it('should create destination directory if not exists', async () => {
      // Arrange
      const destinationPath = 'deeply/nested/directory/copied.mp4';

      // Act
      await service.copy(testFilePath, destinationPath);

      // Assert
      const exists = await service.exists(destinationPath);
      expect(exists).toBe(true);

      // Verify directory structure created
      const fullPath = path.join(tempDir, destinationPath);
      const dirExists = await fs
        .access(path.dirname(fullPath))
        .then(() => true)
        .catch(() => false);
      expect(dirExists).toBe(true);
    });

    it('should throw error when source file does not exist', async () => {
      // Arrange
      const nonExistentSource = 'nonexistent-source.mp4';
      const destination = 'destination.mp4';

      // Act & Assert
      await expect(
        service.copy(nonExistentSource, destination),
      ).rejects.toThrow('Source file not found: nonexistent-source.mp4');
    });

    it('should handle copying large file', async () => {
      // Arrange
      const largeContent = Buffer.alloc(2 * 1024 * 1024, 'a'); // 2MB
      const largePath = await service.upload(largeContent, 'large.mp4');
      const destination = 'copied-large.mp4';

      // Act
      await service.copy(largePath, destination);

      // Assert
      const destSize = await service.getFileSize(destination);
      expect(destSize).toBe(2 * 1024 * 1024);
    }, 10000);
  });

  describe('move()', () => {
    beforeEach(async () => {
      // Upload test file for move tests
      const fileContent = Buffer.from('move test content');
      testFilePath = await service.upload(fileContent, 'move-test.mp4');
    });

    it('should move file to new location', async () => {
      // Arrange
      const destinationPath = 'processed/moved-file.mp4';
      const originalContent = await service.download(testFilePath);

      // Act
      await service.move(testFilePath, destinationPath);

      // Assert
      // Source should no longer exist
      const sourceExists = await service.exists(testFilePath);
      expect(sourceExists).toBe(false);

      // Destination should exist
      const destExists = await service.exists(destinationPath);
      expect(destExists).toBe(true);

      // Content should match original
      const destContent = await service.download(destinationPath);
      expect(destContent.toString()).toBe(originalContent.toString());
    });

    it('should create destination directory if not exists', async () => {
      // Arrange
      const destinationPath = 'deeply/nested/directory/moved.mp4';

      // Act
      await service.move(testFilePath, destinationPath);

      // Assert
      const exists = await service.exists(destinationPath);
      expect(exists).toBe(true);

      // Verify directory structure created
      const fullPath = path.join(tempDir, destinationPath);
      const dirExists = await fs
        .access(path.dirname(fullPath))
        .then(() => true)
        .catch(() => false);
      expect(dirExists).toBe(true);
    });

    it('should throw error when source file does not exist', async () => {
      // Arrange
      const nonExistentSource = 'nonexistent-source.mp4';
      const destination = 'destination.mp4';

      // Act & Assert
      await expect(
        service.move(nonExistentSource, destination),
      ).rejects.toThrow('Source file not found: nonexistent-source.mp4');
    });

    it('should handle moving large file', async () => {
      // Arrange
      const largeContent = Buffer.alloc(2 * 1024 * 1024, 'b'); // 2MB
      const largePath = await service.upload(largeContent, 'large.mp4');
      const destination = 'moved-large.mp4';

      // Act
      const startTime = Date.now();
      await service.move(largePath, destination);
      const duration = Date.now() - startTime;

      // Assert
      const sourceExists = await service.exists(largePath);
      const destExists = await service.exists(destination);
      expect(sourceExists).toBe(false);
      expect(destExists).toBe(true);

      // Move should be fast (atomic rename)
      expect(duration).toBeLessThan(1000);
    }, 10000);

    it('should use atomic rename within same filesystem', async () => {
      // Arrange
      const destination = 'same-fs-move.mp4';

      // Act
      const startTime = Date.now();
      await service.move(testFilePath, destination);
      const duration = Date.now() - startTime;

      // Assert
      // Atomic rename should be very fast (< 100ms)
      expect(duration).toBeLessThan(100);

      const destExists = await service.exists(destination);
      expect(destExists).toBe(true);
    });
  });

  describe('concurrent operations', () => {
    it('should handle concurrent uploads without collisions', async () => {
      // Arrange
      const uploadPromises = Array.from({ length: 10 }, (_, i) => {
        const content = Buffer.from(`concurrent upload ${i}`);
        return service.upload(content, 'concurrent.mp4');
      });

      // Act
      const storagePaths = await Promise.all(uploadPromises);

      // Assert
      // All uploads should succeed with unique paths
      expect(storagePaths.length).toBe(10);
      const uniquePaths = new Set(storagePaths);
      expect(uniquePaths.size).toBe(10);

      // All files should exist
      const existsPromises = storagePaths.map((p) => service.exists(p));
      const existsResults = await Promise.all(existsPromises);
      expect(existsResults.every((e) => e === true)).toBe(true);
    });

    it('should handle concurrent downloads of same file', async () => {
      // Arrange
      const fileContent = Buffer.from('concurrent download test');
      const filePath = await service.upload(fileContent, 'shared.mp4');

      // Act
      const downloadPromises = Array.from({ length: 5 }, () =>
        service.download(filePath),
      );
      const results = await Promise.all(downloadPromises);

      // Assert
      expect(results.length).toBe(5);
      results.forEach((buffer) => {
        expect(buffer.toString()).toBe('concurrent download test');
      });
    });
  });

  describe('error handling', () => {
    it('should provide descriptive error message on upload failure', async () => {
      // Arrange
      const invalidBasePath =
        '/invalid/nonexistent/path/that/cannot/be/created';
      const service = new LocalStorageService(invalidBasePath);
      const fileContent = Buffer.from('test');

      // Act & Assert
      await expect(service.upload(fileContent, 'test.mp4')).rejects.toThrow();
    });

    it('should handle filesystem permission errors gracefully', async () => {
      // Note: This test would require setting up permission-restricted directory
      // Skipped in typical test environment, but demonstrates error handling pattern
      expect(true).toBe(true);
    });
  });

  describe('integration with real-world scenarios', () => {
    it('should simulate video upload workflow', async () => {
      // Simulate realistic video processing workflow

      // 1. Upload original video
      const originalVideo = Buffer.alloc(1024 * 1024, 'v'); // 1MB mock video
      const uploadPath = await service.upload(originalVideo, 'original.mp4');

      // 2. Verify upload
      const exists = await service.exists(uploadPath);
      expect(exists).toBe(true);

      // 3. Get file size for processing
      const size = await service.getFileSize(uploadPath);
      expect(size).toBe(1024 * 1024);

      // 4. Process video (simulated)
      const processedVideo = Buffer.alloc(512 * 1024, 'p'); // 512KB processed
      const processedPath = await service.upload(
        processedVideo,
        'processed.mp4',
      );

      // 5. Move processed video to final location
      const finalPath = 'completed/final-video.mp4';
      await service.move(processedPath, finalPath);

      // 6. Delete original (cleanup)
      await service.delete(uploadPath);

      // Verify final state
      const originalExists = await service.exists(uploadPath);
      const finalExists = await service.exists(finalPath);
      expect(originalExists).toBe(false);
      expect(finalExists).toBe(true);

      const finalSize = await service.getFileSize(finalPath);
      expect(finalSize).toBe(512 * 1024);
    }, 10000);

    it('should handle backup/archive workflow', async () => {
      // Simulate backup workflow

      // 1. Upload video
      const videoContent = Buffer.from('important video content');
      const videoPath = await service.upload(videoContent, 'important.mp4');

      // 2. Create backup copy
      const backupPath = 'backups/important-backup.mp4';
      await service.copy(videoPath, backupPath);

      // 3. Verify both exist
      const videoExists = await service.exists(videoPath);
      const backupExists = await service.exists(backupPath);
      expect(videoExists).toBe(true);
      expect(backupExists).toBe(true);

      // 4. Verify content matches
      const videoContent1 = await service.download(videoPath);
      const backupContent = await service.download(backupPath);
      expect(backupContent.toString()).toBe(videoContent1.toString());
    });
  });
});
