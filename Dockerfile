# Official NestJS Dockerfile with FFmpeg support
FROM node:20

# Force cache bust - this timestamp ensures a clean rebuild
ARG CACHE_BUST=2026-01-09T14:58:00Z
RUN echo "Build timestamp: $CACHE_BUST"

# Install FFmpeg
RUN apt-get update && \
    apt-get install -y ffmpeg && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /usr/src/app

# Copy package files
COPY package*.json ./
COPY tsconfig.json ./

# Install dependencies (including dev for build)
RUN npm install

# Copy source code
COPY . .

# Clean build - ensure fresh compilation
RUN rm -rf dist tsconfig.tsbuildinfo && npm run build

# Verify build output includes download endpoint
RUN ls -la dist/ && test -f dist/main.js && \
    grep -q "downloadVideo" dist/interface-adapters/controllers/video/video.controller.js && \
    echo "✅ Download endpoint verified in compiled output"

# Create directories for uploads and processed files
RUN mkdir -p /usr/src/app/uploads /usr/src/app/processed

# Expose port
EXPOSE 3000

# Start application
CMD ["node", "dist/main"]
