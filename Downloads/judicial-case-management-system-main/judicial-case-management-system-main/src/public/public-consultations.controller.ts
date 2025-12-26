import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { CasesService } from '../cases/cases.service';
import { PrismaService } from '../database/prisma.service';
import { Public } from '../auth/decorators/public.decorator';
import { AssistantLifecycleService } from '../case-chat/services/assistant-lifecycle.service';

export interface CreateConsultationDto {
  legalIssueType: string;
  title: string;
  initialMessage: string;
  clientInfo?: {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
  };
}

@Controller('public/consultations')
export class PublicConsultationsController {
  private readonly logger = new Logger(PublicConsultationsController.name);

  constructor(
    private readonly casesService: CasesService,
    private readonly prismaService: PrismaService,
    private readonly assistantLifecycleService: AssistantLifecycleService,
  ) {}

  @Public()
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createConsultation(
    @Body() createConsultationDto: CreateConsultationDto,
  ): Promise<{
    success: boolean;
    consultation: {
      id: string;
      caseNumber: string;
      title: string;
      status: string;
      createdAt: Date;
    };
    message: string;
  }> {
    try {
      this.logger.log(
        `Creating new consultation: ${createConsultationDto.title}`,
      );

      // Create a new case for the consultation
      const caseData: any = {
        title: createConsultationDto.title,
        description: createConsultationDto.initialMessage,
        type: 'GENERAL' as any,
        status: 'FILED' as any,
        category: createConsultationDto.legalIssueType,
        subject: createConsultationDto.legalIssueType,
        summary: `Initial consultation: ${createConsultationDto.initialMessage}`,
        facts: createConsultationDto.initialMessage,
        filingDate: new Date(),
      };

      // Set the current user as the plaintiff if client info is provided
      if (createConsultationDto.clientInfo) {
        caseData.parties = {
          create: {
            plaintiffs: [
              {
                name: `${createConsultationDto.clientInfo.firstName || 'Client'} ${createConsultationDto.clientInfo.lastName || ''}`.trim(),
                address: '',
                nationalId: '',
                advocate: '',
              },
            ],
          },
        };
      }

      const newCase = await this.prismaService.case.create({
        data: caseData,
      });

      // Create an assistant for this case
      try {
        await this.assistantLifecycleService.createAssistantForCase(
          newCase.id,
        );
        this.logger.log(`Assistant created for case ${newCase.id}`);
      } catch (assistantError) {
        this.logger.error(
          `Failed to create assistant for case ${newCase.id}:`,
          assistantError,
        );
        // Don't fail the consultation creation if assistant creation fails
      }

      this.logger.log(
        `Consultation created successfully with case ID: ${newCase.id}`,
      );

      return {
        success: true,
        consultation: {
          id: newCase.id,
          caseNumber: newCase.caseNumber || `CONS-${newCase.id.slice(-8).toUpperCase()}`,
          title: newCase.title,
          status: newCase.status,
          createdAt: newCase.createdAt,
        },
        message: 'Consultation created successfully',
      };
    } catch (error) {
      this.logger.error('Failed to create consultation:', error);
      throw new BadRequestException({
        success: false,
        message: 'Failed to create consultation',
        error: error.message,
      });
    }
  }
}
