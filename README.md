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
- Remove silent segments from video
- Maintain audio/video sync
- Preserve quality during processing

## Development

### Prerequisites

- Docker and Docker Compose
- Node.js 20+ (for local development)
- pnpm (recommended) or npm

### Setup

1. Clone the repository
2. Copy `.env.example` to `.env` and configure
3. Start services:

```bash
docker-compose up
```

The API will be available at http://localhost:3002

### Local Development (without Docker)

```bash
# Install dependencies
pnpm install

# Start development server
pnpm run start:dev
```

## API Endpoints

### POST /api/videos/process

Upload and process a video to remove silence.

**Request:**
- Content-Type: `multipart/form-data`
- Body: `file` (video file)
- Query Parameters:
  - `silenceThreshold` (optional): dB threshold for silence detection (default: -40)

**Response:**
- Content-Type: `video/mp4` or `video/quicktime`
- Body: Processed video file

**Example:**

```bash
curl -X POST \
  -F "file=@video.mp4" \
  "http://localhost:3002/api/videos/process?silenceThreshold=-35" \
  --output processed-video.mp4
```

## Project Structure

```
src/
├── domains/              # Domain layer (entities, value objects)
│   └── video/
├── usecases/            # Use cases (business logic)
│   └── video/
├── interface-adapters/  # Controllers, repositories, services
│   ├── controllers/
│   ├── data/
│   └── services/
└── main.ts             # Application entry point
```

## Testing

```bash
# Unit tests
pnpm test

# E2E tests
pnpm test:e2e

# Test coverage
pnpm test:cov
```

## Deployment

This API is designed to be deployed on Railway:

1. Connect GitHub repository to Railway
2. Configure environment variables
3. Railway will automatically detect and deploy using Dockerfile

## License

ISC

## Author

Kanaeru Labs
