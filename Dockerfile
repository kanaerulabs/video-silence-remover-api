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

# Install dependencies
RUN npm install

# Copy source code
COPY . .

# Build application
RUN npm run build

# Create directories for uploads and processed files
RUN mkdir -p /usr/src/app/uploads /usr/src/app/processed

# Expose port
EXPOSE 3000

# Start application
CMD ["node", "dist/main"]
