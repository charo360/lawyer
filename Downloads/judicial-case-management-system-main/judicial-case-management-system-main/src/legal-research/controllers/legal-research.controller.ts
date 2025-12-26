import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  HttpStatus,
  HttpCode,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/decorators/roles.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { UserRole, User } from '@prisma/client';
import { CitationExtractorService } from '../services/citation-extractor.service';
import { PrecedentAnalyzerService } from '../services/precedent-analyzer.service';
import {
  ExtractCitationsDto,
  CitationResult,
  LegalReferenceResponse,
  ResearchSessionResponse,
} from '../dto/legal-research.dto';
import { PrismaService } from '../../database/prisma.service';

@Controller('legal-research')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LegalResearchController {
  constructor(
    private readonly citationExtractor: CitationExtractorService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Extract citations from text (manual override for special cases)
   */
  @Post('extract-citations')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.JUDGE, UserRole.REGISTRAR, UserRole.ADMIN)
  async extractCitations(
    @Body() dto: ExtractCitationsDto,
    @CurrentUser() user: User,
  ): Promise<{ citations: CitationResult[]; count: number }> {
    const citations = this.citationExtractor.extractCitations(dto.text);

    // If a document ID is provided, save citations to database
    if (dto.documentId) {
      await this.saveCitationsToDocument(dto.documentId, citations, user.id);
    }

    return {
      citations,
      count: citations.length,
    };
  }

  /**
   * Helper: Save citations to document
   */
  private async saveCitationsToDocument(
    documentId: string,
    citations: CitationResult[],
    userId: string,
  ): Promise<void> {
    // Update document with extracted citations
    await this.prisma.document.update({
      where: { id: documentId },
      data: {
        citations: JSON.parse(JSON.stringify(citations)),
        updatedBy: userId,
      },
    });
  }
}
