import { IsString, IsOptional, IsEnum } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  MeetingPlatform,
  TranscriptionProvider,
} from './start-live-transcription.dto';

export class UploadRecordingDto {
  @ApiPropertyOptional({
    description: 'Meeting platform where recording was made',
    enum: MeetingPlatform,
    example: MeetingPlatform.ZOOM,
  })
  @IsEnum(MeetingPlatform)
  @IsOptional()
  platform?: MeetingPlatform = MeetingPlatform.OTHER;

  @ApiPropertyOptional({
    description: 'Transcription provider to use',
    enum: TranscriptionProvider,
    example: TranscriptionProvider.RECALL_AI_ASYNC,
    default: TranscriptionProvider.RECALL_AI_ASYNC,
  })
  @IsEnum(TranscriptionProvider)
  @IsOptional()
  provider?: TranscriptionProvider = TranscriptionProvider.RECALL_AI_ASYNC;

  @ApiPropertyOptional({
    description: 'Language code for transcription',
    example: 'en',
  })
  @IsString()
  @IsOptional()
  language?: string = 'en';

  @ApiPropertyOptional({
    description: 'Additional metadata',
    example: { recordedBy: 'John Doe', location: 'Courtroom 3' },
  })
  @IsOptional()
  metadata?: Record<string, any>;
}
