/**
 * Video processing status states
 *
 * Represents the lifecycle of a video through the silence removal pipeline:
 * - UPLOADED: Video file received and stored
 * - ANALYZING: Detecting silent segments in audio track
 * - TRIMMING: Removing silent segments from video
 * - COMPLETED: Processing finished successfully
 * - FAILED: Processing encountered an error
 */
export const VideoStatus = {
  UPLOADED: 'UPLOADED',
  ANALYZING: 'ANALYZING',
  TRIMMING: 'TRIMMING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
} as const;

export type VideoStatus = (typeof VideoStatus)[keyof typeof VideoStatus];
