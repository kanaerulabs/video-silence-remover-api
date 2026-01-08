# Test Video Fixtures

This directory contains video fixtures for integration testing the FFmpegVideoProcessingService.

## Fixtures

### Automatic Generation
Test videos are automatically generated when running integration tests if they don't already exist:

1. **test-video.mp4** (5 seconds)
   - Simple video with continuous audio tone (1000 Hz sine wave)
   - Blue colored background (640x480)
   - Used for testing metadata extraction and operations on videos without silence

2. **test-video-with-silence.mp4** (7 seconds)
   - Video with silence pattern: 2s audio → 3s silence → 2s audio
   - Blue colored background (640x480)
   - Used for testing silence detection functionality

### Manual Creation (Optional)

If you want to pre-create the fixtures manually instead of automatic generation:

```bash
cd test/fixtures/videos

# Create simple test video (5 seconds)
ffmpeg -y -f lavfi -i "color=c=blue:s=640x480:d=5" \
  -f lavfi -i "sine=frequency=1000:duration=5" \
  -c:v libx264 -preset ultrafast -c:a aac -shortest test-video.mp4

# Create test video with silence (7 seconds: 2s audio, 3s silence, 2s audio)
# Step 1: Create audio segments
ffmpeg -y -f lavfi -i "sine=frequency=1000:duration=2" audio1.wav
ffmpeg -y -f lavfi -i "anullsrc=r=44100:cl=stereo:d=3" audio2.wav
ffmpeg -y -f lavfi -i "sine=frequency=1000:duration=2" audio3.wav

# Step 2: Concatenate audio
echo "file 'audio1.wav'" > concat.txt
echo "file 'audio2.wav'" >> concat.txt
echo "file 'audio3.wav'" >> concat.txt
ffmpeg -y -f concat -safe 0 -i concat.txt -c copy final_audio.wav

# Step 3: Create video with concatenated audio
ffmpeg -y -f lavfi -i "color=c=blue:s=640x480:d=7" \
  -i final_audio.wav -c:v libx264 -preset ultrafast -c:a aac \
  -shortest test-video-with-silence.mp4

# Cleanup
rm audio1.wav audio2.wav audio3.wav concat.txt final_audio.wav
```

## Requirements

- FFmpeg must be installed and available in PATH
- Tests will skip gracefully if FFmpeg is not found

## Integration Test Behavior

The integration tests will:
1. Check if FFmpeg is installed
2. Skip all tests if FFmpeg is not available (with warning message)
3. Create fixtures automatically on first run if they don't exist
4. Reuse existing fixtures on subsequent runs
5. Clean up temporary output files after each test

## .gitignore

These video fixtures are ignored in git (.mp4 files) to keep the repository size small. They are automatically regenerated when tests run.
