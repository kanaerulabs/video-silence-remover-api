# Official NestJS Dockerfile with FFmpeg support
FROM node:20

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

# Verify build output
RUN ls -la dist/ && test -f dist/main.js

# Create directories for uploads and processed files
RUN mkdir -p /usr/src/app/uploads /usr/src/app/processed

# Expose port
EXPOSE 3000

# Start application
CMD ["node", "dist/main"]
