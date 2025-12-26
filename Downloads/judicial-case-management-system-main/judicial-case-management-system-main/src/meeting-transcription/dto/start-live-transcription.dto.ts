import { IsString, IsEnum, IsOptional, IsUrl } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum MeetingPlatform {
  ZOOM = 'ZOOM',
  GOOGLE_MEET = 'GOOGLE_MEET',
  MICROSOFT_TEAMS = 'MICROSOFT_TEAMS',
  OTHER = 'OTHER',
}

export enum TranscriptionProvider {
  MEETING_CAPTIONS = 'MEETING_CAPTIONS', // Native platform captions
  RECALL_AI_ASYNC = 'RECALL_AI_ASYNC', // Recall.ai async transcription
}

export class StartLiveTranscriptionDto {
  @ApiProperty({
    description: 'Meeting URL to join',
    example: 'https://meet.google.com/abc-defg-hij',
  })
  @IsUrl()
  @IsString()
  meetingUrl: string;

  @ApiProperty({
    description: 'Meeting platform',
    enum: MeetingPlatform,
    example: MeetingPlatform.GOOGLE_MEET,
  })
  @IsEnum(MeetingPlatform)
  platform: MeetingPlatform;

  @ApiPropertyOptional({
    description: 'Transcription provider to use',
    enum: TranscriptionProvider,
    example: TranscriptionProvider.MEETING_CAPTIONS,
    default: TranscriptionProvider.MEETING_CAPTIONS,
  })
  @IsEnum(TranscriptionProvider)
  @IsOptional()
  provider?: TranscriptionProvider = TranscriptionProvider.MEETING_CAPTIONS;

  @ApiPropertyOptional({
    description: 'Custom bot name',
    example: 'Court Recording Bot',
  })
  @IsString()
  @IsOptional()
  botName?: string;
}
