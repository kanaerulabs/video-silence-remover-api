const fs = require('fs');
const path = '/Users/shreyasshinde/Desktop/github/kanaeru/repositories/companies/sandy-labs/video-silence-remover-api/test/unit/usecases/video-trimming/video-trimming.usecase.spec.ts';

let content = fs.readFileSync(path, 'utf8');

// Remove mockStorageService parameter from method signatures
content = content.replace(
  /mockProcessingService: jest\.Mocked<IVideoProcessingService>,\n    mockStorageService: jest\.Mocked<IStorageService>,/g,
  'mockProcessingService: jest.Mocked<IVideoProcessingService>,'
);

fs.writeFileSync(path, content, 'utf8');
console.log('Fixed mockStorageService parameters');
