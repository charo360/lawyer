import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '../database/database.module';
import { LegalResearchController } from './controllers/legal-research.controller';
import { CitationExtractorService } from './services/citation-extractor.service';
import { LegalSearchService } from './services/legal-search.service';
import { PrecedentAnalyzerService } from './services/precedent-analyzer.service';
import { KenyaLawResearchService } from './services/kenya-law-research.service';
import { HttpModule } from '@nestjs/axios';

@Module({
  imports: [ConfigModule, DatabaseModule, HttpModule],
  controllers: [LegalResearchController],
  providers: [
    CitationExtractorService,
    LegalSearchService,
    PrecedentAnalyzerService,
    KenyaLawResearchService,
  ],
  exports: [
    CitationExtractorService,
    LegalSearchService, // Keep for background processor
    PrecedentAnalyzerService,
    KenyaLawResearchService,
  ],
})
export class LegalResearchModule {}
