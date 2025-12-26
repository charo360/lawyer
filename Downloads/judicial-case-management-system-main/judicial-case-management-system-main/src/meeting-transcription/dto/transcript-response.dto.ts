import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProcessingStatus } from '@prisma/client';

export class TranscriptStatusDto {
  @ApiProperty({
    description: 'Hearing ID',
    example: 'clx1234567890abcdefgh',
  })
  hearingId: string;

  @ApiProperty({
    description: 'Processing status',
    enum: ProcessingStatus,
    example: ProcessingStatus.COMPLETED,
  })
  status: ProcessingStatus;

  @ApiPropertyOptional({
    description: 'Recall.ai bot ID',
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  })
  recallBotId?: string;

  @ApiPropertyOptional({
    description: 'Recall.ai recording ID',
    example: '7d7387b1-874f-4950-a5b9-1ba6660e2f95',
  })
  recallRecordingId?: string;

  @ApiPropertyOptional({
    description: 'Recall.ai transcript ID',
    example: '0b85d2f9-d54a-47f6-b28d-4c63229f4035',
  })
  recallTranscriptId?: string;

  @ApiPropertyOptional({
    description: 'Progress percentage',
    example: 75,
  })
  progress?: number;

  @ApiPropertyOptional({
    description: 'Error message if failed',
    example: 'Bot failed to join the meeting',
  })
  error?: string;

  @ApiPropertyOptional({
    description: 'Webhook status',
    example: 'transcript.done',
  })
  webhookStatus?: string;

  @ApiProperty({
    description: 'Is transcript available',
    example: true,
  })
  isAvailable: boolean;

  @ApiPropertyOptional({
    description: 'Is added to case knowledge base',
    example: true,
  })
  addedToKnowledgeBase?: boolean;
}

export class SpeakerSegment {
  @ApiProperty()
  participantId: number;

  @ApiProperty()
  participantName: string;

  @ApiProperty()
  isHost: boolean;

  @ApiProperty()
  text: string;

  @ApiProperty()
  startTimestamp: { relative: number; absolute: string };

  @ApiProperty()
  endTimestamp: { relative: number; absolute: string };
}

export class TranscriptResponseDto {
  @ApiProperty({
    description: 'Transcript ID',
    example: 'clx1234567890abcdefgh',
  })
  id: string;

  @ApiProperty({
    description: 'Hearing ID',
    example: 'clx1234567890abcdefgh',
  })
  hearingId: string;

  @ApiProperty({
    description: 'Case ID',
    example: 'clx1234567890abcdefgh',
  })
  caseId: string;

  @ApiProperty({
    description: 'Full formatted transcript',
    example: 'Judge: Please state your case...\nAdvocate: Your honor...',
  })
  fullTranscript: string;

  @ApiPropertyOptional({
    description: 'AI-generated summary',
    example: 'The hearing covered three main issues...',
  })
  summary?: string;

  @ApiPropertyOptional({
    description: 'Speaker segments with timestamps',
    type: [SpeakerSegment],
  })
  speakerSegments?: SpeakerSegment[];

  @ApiPropertyOptional({
    description: 'Key points discussed',
    example: [
      'Motion for summary judgment was heard',
      'Evidence was presented',
    ],
  })
  keyPoints?: string[];

  @ApiPropertyOptional({
    description: 'Action items identified',
    example: [
      'File written submissions by 2025-02-15',
      'Schedule next hearing',
    ],
  })
  actionItems?: string[];

  @ApiProperty({
    description: 'Participant count',
    example: 5,
  })
  participantCount: number;

  @ApiProperty({
    description: 'Word count',
    example: 15420,
  })
  wordCount?: number;

  @ApiProperty({
    description: 'Duration in seconds',
    example: 3600,
  })
  duration?: number;

  @ApiProperty({
    description: 'Language',
    example: 'en',
  })
  language: string;

  @ApiProperty({
    description: 'Confidence score',
    example: 0.95,
  })
  confidenceScore?: number;

  @ApiProperty({
    description: 'Added to case knowledge base',
    example: true,
  })
  addedToKnowledgeBase: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}
