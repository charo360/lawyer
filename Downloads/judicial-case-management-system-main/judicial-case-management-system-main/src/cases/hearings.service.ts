import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import {
  CreateHearingDto,
  UpdateHearingDto,
  HearingResponseDto,
} from './dto/hearing.dto';

@Injectable()
export class HearingsService {
  private readonly logger = new Logger(HearingsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async createHearing(
    caseId: string,
    createHearingDto: CreateHearingDto,
    userId: string,
  ): Promise<HearingResponseDto> {
    this.logger.log(`Creating hearing for case: ${caseId}`);

    // Verify case exists
    const caseExists = await this.prisma.case.findUnique({
      where: { id: caseId },
    });

    if (!caseExists) {
      throw new NotFoundException(`Case with ID ${caseId} not found`);
    }

    // Validate virtual hearing requirements
    if (createHearingDto.isVirtual) {
      if (!createHearingDto.virtualLink) {
        throw new BadRequestException(
          'Virtual link is required for virtual hearings',
        );
      }
      if (!createHearingDto.meetingPlatform) {
        throw new BadRequestException(
          'Meeting platform is required for virtual hearings',
        );
      }
    }

    // Create hearing
    const hearing = await this.prisma.hearing.create({
      data: {
        caseId,
        scheduledDateTime: new Date(createHearingDto.scheduledDateTime),
        hearingType: createHearingDto.hearingType,
        courtroom: createHearingDto.courtroom,
        status: createHearingDto.status || 'SCHEDULED',
        isVirtual: createHearingDto.isVirtual || false,
        virtualLink: createHearingDto.virtualLink,
        meetingPlatform: createHearingDto.meetingPlatform,
        purpose: createHearingDto.purpose,
        agenda: createHearingDto.agenda,
        duration: createHearingDto.expectedDuration,
        judgeId: createHearingDto.judgeId,
        attendees: createHearingDto.participants
          ? { participants: createHearingDto.participants }
          : undefined,
        notes: createHearingDto.notes,
      },
    });

    // Create activity log
    await this.prisma.caseActivity.create({
      data: {
        caseId,
        userId,
        action: 'HEARING_SCHEDULED',
        description: `Scheduled ${createHearingDto.hearingType} hearing for ${new Date(createHearingDto.scheduledDateTime).toLocaleDateString()}`,
        metadata: {
          hearingId: hearing.id,
          hearingType: createHearingDto.hearingType,
          isVirtual: createHearingDto.isVirtual,
        },
      },
    });

    this.logger.log(`Hearing created successfully: ${hearing.id}`);
    return hearing as HearingResponseDto;
  }

  async getHearingsByCase(caseId: string): Promise<HearingResponseDto[]> {
    const hearings = await this.prisma.hearing.findMany({
      where: { caseId },
      orderBy: { scheduledDateTime: 'desc' },
      include: {
        judge: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },
    });

    return hearings as any;
  }

  async getHearingById(
    hearingId: string,
    caseId: string,
  ): Promise<HearingResponseDto> {
    const hearing = await this.prisma.hearing.findFirst({
      where: {
        id: hearingId,
        caseId,
      },
      include: {
        judge: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
        case: {
          select: {
            id: true,
            caseNumber: true,
            title: true,
          },
        },
      },
    });

    if (!hearing) {
      throw new NotFoundException(
        `Hearing with ID ${hearingId} not found for case ${caseId}`,
      );
    }

    return hearing as any;
  }

  async updateHearing(
    hearingId: string,
    caseId: string,
    updateHearingDto: UpdateHearingDto,
    userId: string,
  ): Promise<HearingResponseDto> {
    this.logger.log(`Updating hearing: ${hearingId}`);

    // Verify hearing exists
    const existingHearing = await this.prisma.hearing.findFirst({
      where: {
        id: hearingId,
        caseId,
      },
    });

    if (!existingHearing) {
      throw new NotFoundException(
        `Hearing with ID ${hearingId} not found for case ${caseId}`,
      );
    }

    // Validate virtual hearing requirements if updating to virtual
    if (updateHearingDto.isVirtual !== undefined) {
      if (
        updateHearingDto.isVirtual &&
        !updateHearingDto.virtualLink &&
        !existingHearing.virtualLink
      ) {
        throw new BadRequestException(
          'Virtual link is required for virtual hearings',
        );
      }
    }

    // Update hearing
    const hearing = await this.prisma.hearing.update({
      where: { id: hearingId },
      data: {
        ...(updateHearingDto.scheduledDateTime && {
          scheduledDateTime: new Date(updateHearingDto.scheduledDateTime),
        }),
        ...(updateHearingDto.hearingType && {
          hearingType: updateHearingDto.hearingType,
        }),
        ...(updateHearingDto.courtroom && {
          courtroom: updateHearingDto.courtroom,
        }),
        ...(updateHearingDto.status && { status: updateHearingDto.status }),
        ...(updateHearingDto.isVirtual !== undefined && {
          isVirtual: updateHearingDto.isVirtual,
        }),
        ...(updateHearingDto.virtualLink && {
          virtualLink: updateHearingDto.virtualLink,
        }),
        ...(updateHearingDto.meetingPlatform && {
          meetingPlatform: updateHearingDto.meetingPlatform,
        }),
        ...(updateHearingDto.purpose && { purpose: updateHearingDto.purpose }),
        ...(updateHearingDto.agenda && { agenda: updateHearingDto.agenda }),
        ...(updateHearingDto.expectedDuration !== undefined && {
          duration: updateHearingDto.expectedDuration,
        }),
        ...(updateHearingDto.judgeId && { judgeId: updateHearingDto.judgeId }),
        ...(updateHearingDto.participants && {
          attendees: { participants: updateHearingDto.participants },
        }),
        ...(updateHearingDto.notes && { notes: updateHearingDto.notes }),
        ...(updateHearingDto.outcome && { outcome: updateHearingDto.outcome }),
      },
    });

    // Create activity log
    await this.prisma.caseActivity.create({
      data: {
        caseId,
        userId,
        action: 'HEARING_UPDATED',
        description: `Updated hearing details`,
        metadata: {
          hearingId: hearing.id,
          changes: JSON.parse(JSON.stringify(updateHearingDto)),
        },
      },
    });

    this.logger.log(`Hearing updated successfully: ${hearing.id}`);
    return hearing as HearingResponseDto;
  }

  async deleteHearing(
    hearingId: string,
    caseId: string,
    userId: string,
  ): Promise<{ success: boolean; message: string }> {
    this.logger.log(`Deleting hearing: ${hearingId}`);

    // Verify hearing exists
    const existingHearing = await this.prisma.hearing.findFirst({
      where: {
        id: hearingId,
        caseId,
      },
    });

    if (!existingHearing) {
      throw new NotFoundException(
        `Hearing with ID ${hearingId} not found for case ${caseId}`,
      );
    }

    // Check if hearing has transcription
    if (existingHearing.recallBotId || existingHearing.isLiveTranscription) {
      throw new BadRequestException(
        'Cannot delete hearing with active transcription. Stop transcription first.',
      );
    }

    // Delete hearing
    await this.prisma.hearing.delete({
      where: { id: hearingId },
    });

    // Create activity log
    await this.prisma.caseActivity.create({
      data: {
        caseId,
        userId,
        action: 'HEARING_CANCELLED',
        description: `Cancelled ${existingHearing.hearingType} hearing scheduled for ${existingHearing.scheduledDateTime.toLocaleDateString()}`,
        metadata: {
          hearingId,
          hearingType: existingHearing.hearingType,
        },
      },
    });

    this.logger.log(`Hearing deleted successfully: ${hearingId}`);
    return {
      success: true,
      message: 'Hearing deleted successfully',
    };
  }
}
