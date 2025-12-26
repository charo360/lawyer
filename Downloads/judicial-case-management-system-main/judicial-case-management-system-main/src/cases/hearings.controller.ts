import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';
import { ParseCuidPipe } from '../common/pipes/parse-cuid.pipe';
import { HearingsService } from './hearings.service';
import {
  CreateHearingDto,
  UpdateHearingDto,
  HearingResponseDto,
} from './dto/hearing.dto';

@ApiTags('Hearings')
@Controller('cases/:caseId/hearings')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class HearingsController {
  constructor(private readonly hearingsService: HearingsService) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a new hearing',
    description: 'Schedule a new hearing for a case',
  })
  @ApiParam({ name: 'caseId', description: 'Case ID' })
  @ApiResponse({
    status: 201,
    description: 'Hearing created successfully',
    type: HearingResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Case not found' })
  async createHearing(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @Body() createHearingDto: CreateHearingDto,
    @CurrentUser('id') userId: string,
  ): Promise<HearingResponseDto> {
    return this.hearingsService.createHearing(caseId, createHearingDto, userId);
  }

  @Get()
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  @ApiOperation({
    summary: 'Get all hearings for a case',
    description: 'Retrieve all hearings scheduled for a specific case',
  })
  @ApiParam({ name: 'caseId', description: 'Case ID' })
  @ApiResponse({
    status: 200,
    description: 'Hearings retrieved successfully',
    type: [HearingResponseDto],
  })
  async getHearings(
    @Param('caseId', ParseCuidPipe) caseId: string,
  ): Promise<HearingResponseDto[]> {
    return this.hearingsService.getHearingsByCase(caseId);
  }

  @Get(':hearingId')
  @Roles(
    UserRole.ADMIN,
    UserRole.REGISTRAR,
    UserRole.JUDGE,
    UserRole.CLERK,
    UserRole.ADVOCATE,
  )
  @ApiOperation({
    summary: 'Get hearing by ID',
    description: 'Retrieve detailed information about a specific hearing',
  })
  @ApiParam({ name: 'caseId', description: 'Case ID' })
  @ApiParam({ name: 'hearingId', description: 'Hearing ID' })
  @ApiResponse({
    status: 200,
    description: 'Hearing retrieved successfully',
    type: HearingResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Hearing not found' })
  async getHearing(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @Param('hearingId', ParseCuidPipe) hearingId: string,
  ): Promise<HearingResponseDto> {
    return this.hearingsService.getHearingById(hearingId, caseId);
  }

  @Put(':hearingId')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR, UserRole.JUDGE, UserRole.CLERK)
  @ApiOperation({
    summary: 'Update hearing',
    description: 'Update hearing details',
  })
  @ApiParam({ name: 'caseId', description: 'Case ID' })
  @ApiParam({ name: 'hearingId', description: 'Hearing ID' })
  @ApiResponse({
    status: 200,
    description: 'Hearing updated successfully',
    type: HearingResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Hearing not found' })
  async updateHearing(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @Param('hearingId', ParseCuidPipe) hearingId: string,
    @Body() updateHearingDto: UpdateHearingDto,
    @CurrentUser('id') userId: string,
  ): Promise<HearingResponseDto> {
    return this.hearingsService.updateHearing(
      hearingId,
      caseId,
      updateHearingDto,
      userId,
    );
  }

  @Delete(':hearingId')
  @Roles(UserRole.ADMIN, UserRole.REGISTRAR)
  @ApiOperation({
    summary: 'Delete hearing',
    description: 'Cancel/delete a scheduled hearing',
  })
  @ApiParam({ name: 'caseId', description: 'Case ID' })
  @ApiParam({ name: 'hearingId', description: 'Hearing ID' })
  @ApiResponse({
    status: 200,
    description: 'Hearing deleted successfully',
  })
  @ApiResponse({ status: 404, description: 'Hearing not found' })
  async deleteHearing(
    @Param('caseId', ParseCuidPipe) caseId: string,
    @Param('hearingId', ParseCuidPipe) hearingId: string,
    @CurrentUser('id') userId: string,
  ): Promise<{ success: boolean; message: string }> {
    return this.hearingsService.deleteHearing(hearingId, caseId, userId);
  }
}
