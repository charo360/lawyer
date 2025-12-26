import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsEnum,
  IsOptional,
  IsBoolean,
  IsDateString,
  IsUrl,
  IsArray,
} from 'class-validator';
import { HearingType, HearingStatus, MeetingPlatform } from '@prisma/client';

export class CreateHearingDto {
  @ApiProperty({
    description: 'Scheduled date and time for the hearing',
    example: '2025-10-15T10:00:00.000Z',
  })
  @IsDateString()
  scheduledDateTime: string;

  @ApiProperty({
    description: 'Type of hearing',
    enum: HearingType,
    example: HearingType.HEARING,
  })
  @IsEnum(HearingType)
  hearingType: HearingType;

  @ApiProperty({
    description: 'Courtroom or location',
    example: 'Courtroom 5',
  })
  @IsString()
  courtroom: string;

  @ApiPropertyOptional({
    description: 'Hearing status',
    enum: HearingStatus,
    example: HearingStatus.SCHEDULED,
    default: HearingStatus.SCHEDULED,
  })
  @IsEnum(HearingStatus)
  @IsOptional()
  status?: HearingStatus = HearingStatus.SCHEDULED;

  @ApiPropertyOptional({
    description: 'Whether this is a virtual hearing',
    example: true,
    default: false,
  })
  @IsBoolean()
  @IsOptional()
  isVirtual?: boolean = false;

  @ApiPropertyOptional({
    description: 'Virtual meeting link (required if isVirtual is true)',
    example: 'https://meet.google.com/abc-defg-hij',
  })
  @IsUrl()
  @IsOptional()
  virtualLink?: string;

  @ApiPropertyOptional({
    description: 'Meeting platform (required if isVirtual is true)',
    enum: MeetingPlatform,
    example: MeetingPlatform.GOOGLE_MEET,
  })
  @IsEnum(MeetingPlatform)
  @IsOptional()
  meetingPlatform?: MeetingPlatform;

  @ApiPropertyOptional({
    description: 'Purpose of the hearing',
    example: 'Preliminary hearing to discuss jurisdiction',
  })
  @IsString()
  @IsOptional()
  purpose?: string;

  @ApiPropertyOptional({
    description: 'Hearing agenda',
    example: 'Discussion of preliminary objections and scheduling',
  })
  @IsString()
  @IsOptional()
  agenda?: string;

  @ApiPropertyOptional({
    description: 'Expected duration in minutes',
    example: 60,
  })
  @IsOptional()
  expectedDuration?: number;

  @ApiPropertyOptional({
    description: 'Judge assigned to this hearing',
    example: 'cmgmmpemq0000yiwwm2g7zbyi',
  })
  @IsString()
  @IsOptional()
  judgeId?: string;

  @ApiPropertyOptional({
    description: 'List of participant IDs',
    example: ['user_id_1', 'user_id_2'],
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  participants?: string[];

  @ApiPropertyOptional({
    description: 'Additional notes',
    example: 'Reminder to prepare witness statements',
  })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class UpdateHearingDto {
  @ApiPropertyOptional({
    description: 'Scheduled date and time for the hearing',
    example: '2025-10-15T10:00:00.000Z',
  })
  @IsDateString()
  @IsOptional()
  scheduledDateTime?: string;

  @ApiPropertyOptional({
    description: 'Type of hearing',
    enum: HearingType,
    example: HearingType.HEARING,
  })
  @IsEnum(HearingType)
  @IsOptional()
  hearingType?: HearingType;

  @ApiPropertyOptional({
    description: 'Courtroom or location',
    example: 'Courtroom 5',
  })
  @IsString()
  @IsOptional()
  courtroom?: string;

  @ApiPropertyOptional({
    description: 'Hearing status',
    enum: HearingStatus,
    example: HearingStatus.SCHEDULED,
  })
  @IsEnum(HearingStatus)
  @IsOptional()
  status?: HearingStatus;

  @ApiPropertyOptional({
    description: 'Whether this is a virtual hearing',
    example: true,
  })
  @IsBoolean()
  @IsOptional()
  isVirtual?: boolean;

  @ApiPropertyOptional({
    description: 'Virtual meeting link',
    example: 'https://meet.google.com/abc-defg-hij',
  })
  @IsUrl()
  @IsOptional()
  virtualLink?: string;

  @ApiPropertyOptional({
    description: 'Meeting platform',
    enum: MeetingPlatform,
    example: MeetingPlatform.GOOGLE_MEET,
  })
  @IsEnum(MeetingPlatform)
  @IsOptional()
  meetingPlatform?: MeetingPlatform;

  @ApiPropertyOptional({
    description: 'Purpose of the hearing',
    example: 'Preliminary hearing to discuss jurisdiction',
  })
  @IsString()
  @IsOptional()
  purpose?: string;

  @ApiPropertyOptional({
    description: 'Hearing agenda',
    example: 'Discussion of preliminary objections and scheduling',
  })
  @IsString()
  @IsOptional()
  agenda?: string;

  @ApiPropertyOptional({
    description: 'Expected duration in minutes',
    example: 60,
  })
  @IsOptional()
  expectedDuration?: number;

  @ApiPropertyOptional({
    description: 'Judge assigned to this hearing',
    example: 'cmgmmpemq0000yiwwm2g7zbyi',
  })
  @IsString()
  @IsOptional()
  judgeId?: string;

  @ApiPropertyOptional({
    description: 'List of participant IDs',
    example: ['user_id_1', 'user_id_2'],
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  participants?: string[];

  @ApiPropertyOptional({
    description: 'Additional notes',
    example: 'Reminder to prepare witness statements',
  })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({
    description: 'Outcome/result of the hearing',
    example: 'Case adjourned to November 15',
  })
  @IsString()
  @IsOptional()
  outcome?: string;
}

export class HearingResponseDto {
  @ApiProperty({
    description: 'Hearing ID',
    example: 'cmgmn185i0002yicbu013q9pc',
  })
  id: string;

  @ApiProperty({ description: 'Case ID', example: 'cmgmn18560000yicbka591u7t' })
  caseId: string;

  @ApiProperty({
    description: 'Scheduled date and time',
    example: '2025-10-15T10:00:00.000Z',
  })
  scheduledDateTime: Date;

  @ApiProperty({
    description: 'Hearing type',
    enum: HearingType,
    example: HearingType.HEARING,
  })
  hearingType: HearingType;

  @ApiProperty({ description: 'Courtroom', example: 'Courtroom 5' })
  courtroom: string;

  @ApiProperty({
    description: 'Hearing status',
    enum: HearingStatus,
    example: HearingStatus.SCHEDULED,
  })
  status: HearingStatus;

  @ApiProperty({ description: 'Is virtual hearing', example: true })
  isVirtual: boolean;

  @ApiPropertyOptional({
    description: 'Virtual meeting link',
    example: 'https://meet.google.com/abc-defg-hij',
  })
  virtualLink?: string;

  @ApiPropertyOptional({
    description: 'Meeting platform',
    enum: MeetingPlatform,
    example: MeetingPlatform.GOOGLE_MEET,
  })
  meetingPlatform?: MeetingPlatform;

  @ApiPropertyOptional({
    description: 'Purpose',
    example: 'Preliminary hearing',
  })
  purpose?: string;

  @ApiPropertyOptional({ description: 'Agenda', example: 'Discussion...' })
  agenda?: string;

  @ApiPropertyOptional({
    description: 'Expected duration in minutes',
    example: 60,
  })
  expectedDuration?: number;

  @ApiPropertyOptional({ description: 'Judge ID' })
  judgeId?: string;

  @ApiPropertyOptional({ description: 'Participant IDs', type: [String] })
  participants?: string[];

  @ApiPropertyOptional({ description: 'Notes' })
  notes?: string;

  @ApiPropertyOptional({ description: 'Outcome' })
  outcome?: string;

  @ApiPropertyOptional({ description: 'Transcript summary' })
  transcriptSummary?: any;

  @ApiPropertyOptional({ description: 'Live transcription active' })
  isLiveTranscription?: boolean;

  @ApiPropertyOptional({ description: 'Recall.ai bot ID' })
  recallBotId?: string;

  @ApiProperty({
    description: 'Created at',
    example: '2025-10-11T19:00:00.000Z',
  })
  createdAt: Date;

  @ApiProperty({
    description: 'Updated at',
    example: '2025-10-11T19:00:00.000Z',
  })
  updatedAt: Date;
}
