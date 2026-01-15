# Video Silence Remover API

API service to detect and remove silence from videos using FFmpeg.

## Tech Stack

- **Language**: TypeScript
- **Framework**: NestJS
- **Database**: PostgreSQL
- **Video Processing**: FFmpeg
- **Hosting**: Railway

## Features

- Upload videos (MP4, MOV) up to 500MB
- Detect silent segments in audio track
- Configurable silence threshold (default: -40dB)
- Configurable minimum silence duration (default: 0.5s)
- Remove silent segments from video
- Chunked processing to handle large files without OOM
- Maintain audio/video sync
- Preserve quality during processing

## Live Demo

- **API Documentation**: [Swagger UI](https://backend-production-d3af.up.railway.app/api/docs)
- **Source Code**: [GitHub](https://github.com/kanaerulabs/video-silence-remover-api)

## Development

### Prerequisites

- Docker and Docker Compose
- Node.js 20+ (for local development)
- pnpm (recommended) or npm
- FFmpeg (for local development without Docker)

### Setup

1. Clone the repository
2. Copy `.env.example` to `.env` and configure
3. Start services:

```bash
docker-compose up
```

The API will be available at http://localhost:3003

### Local Development (without Docker)

```bash
# Install dependencies
pnpm install

# Start development server
pnpm run start:dev
```

## API Endpoints

### POST /api/videos/process

Upload a video file for processing.

**Request:**
- Content-Type: `multipart/form-data`
- Body: `file` (video file, MP4 or MOV, max 500MB)

**Response:**
```json
{
  "id": "uuid",
  "filename": "video.mp4",
  "status": "UPLOADED",
  "createdAt": "2026-01-08T12:00:00Z"
}
```

### POST /api/videos/:id/analyze

Analyze a video for silent segments.

**Request:**
- Query Parameters:
  - `thresholdDb` (optional): dB threshold for silence detection (default: -40)
  - `minDuration` (optional): Minimum silence duration in seconds (default: 0.5)

**Response:**
```json
{
  "id": "uuid",
  "status": "ANALYZED",
  "silentSegments": [
    { "start": 0.0, "end": 2.5, "duration": 2.5 },
    { "start": 10.0, "end": 12.0, "duration": 2.0 }
  ]
}
```

### POST /api/videos/:id/trim

Remove detected silent segments from the video.

**Response:**
```json
{
  "id": "uuid",
  "status": "TRIMMED",
  "processedFilename": "processed_video.mp4"
}
```

### GET /api/videos/:id/download

Download the processed video file.

**Response:**
- Content-Type: `video/mp4` or `video/quicktime`
- Body: Processed video file stream

## Project Structure

```
src/
├── domains/              # Domain layer (entities, value objects)
│   └── core/video/
├── usecases/             # Use cases (business logic)
│   ├── silence-detection/
│   ├── video-trimming/
│   └── video-upload/
├── interface-adapters/   # Controllers, repositories, services
│   ├── controllers/
│   ├── repositories/
│   └── services/
├── frameworks/           # Framework-specific code
│   ├── databases/
│   └── web/
└── main.ts               # Application entry point
```

## Testing

```bash
# Unit tests
pnpm test

# Integration tests (requires Docker services running)
pnpm test:e2e

# Test coverage
pnpm test:cov
```

## Deployment

This API is designed to be deployed on Railway:

1. Connect GitHub repository to Railway
2. Configure environment variables (see `.env.example`)
3. Railway will automatically detect and deploy using Dockerfile

## Credits

**Vision Lead**: [Sandy](https://www.linkedin.com/in/sandeep-ai)

**Development**: [Kanaeru Labs](https://github.com/kanaerulabs)

Built with AI-powered development using [Kanaeru](https://kanaeru.ai) - delivering production-ready solutions in record time.

## License

MIT License - see [LICENSE](LICENSE) for details.
