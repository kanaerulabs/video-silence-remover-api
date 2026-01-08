import { VideoTrimmingUseCase } from '../../../../src/usecases/video-trimming/video-trimming.usecase';
import { MockVideoRepository } from '../../mocks/video-repository.mock';
import { MockVideoProcessingService } from '../../mocks/video-processing-service.mock';
import { MockStorageService } from '../../mocks/storage-service.mock';

/**
 * Test Runner for VideoTrimmingUseCase
 *
 * Creates mock instances with Jest spies and wires them into the use case for testing.
 * Provides isolated test environment with properly mocked dependencies.
 */

// Create mock instances
export const mockVideoRepository = new MockVideoRepository();
export const mockVideoProcessingService = new MockVideoProcessingService();
export const mockStorageService = new MockStorageService();

// Set up Jest spies on all methods
jest.spyOn(mockVideoRepository, 'findById');
jest.spyOn(mockVideoRepository, 'update');
jest.spyOn(mockVideoRepository, 'save');
jest.spyOn(mockVideoRepository, 'delete');
jest.spyOn(mockVideoRepository, 'findByStatus');
jest.spyOn(mockVideoRepository, 'findByDateRange');
jest.spyOn(mockVideoRepository, 'exists');
jest.spyOn(mockVideoRepository, 'countByStatus');

jest.spyOn(mockVideoProcessingService, 'detectSilence');
jest.spyOn(mockVideoProcessingService, 'removeSegments');
jest.spyOn(mockVideoProcessingService, 'getMetadata');
jest.spyOn(mockVideoProcessingService, 'extractAudio');
jest.spyOn(mockVideoProcessingService, 'validateVideoFile');

jest.spyOn(mockStorageService, 'upload');
jest.spyOn(mockStorageService, 'download');
jest.spyOn(mockStorageService, 'delete');
jest.spyOn(mockStorageService, 'getPath');
jest.spyOn(mockStorageService, 'exists');
jest.spyOn(mockStorageService, 'getFileSize');
jest.spyOn(mockStorageService, 'copy');
jest.spyOn(mockStorageService, 'move');
jest.spyOn(mockStorageService, 'getFileStream');

// Instantiate use case with mocks
export const videoTrimmingUseCase = new VideoTrimmingUseCase(
  mockVideoRepository,
  mockVideoProcessingService,
  mockStorageService,
);
