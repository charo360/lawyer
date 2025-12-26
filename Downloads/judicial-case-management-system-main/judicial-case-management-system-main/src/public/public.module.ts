import { Module, forwardRef } from '@nestjs/common';
import { PublicConsultationsController } from './public-consultations.controller';
import { CasesModule } from '../cases/cases.module';
import { CaseChatModule } from '../case-chat/case-chat.module';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [
    DatabaseModule,
    forwardRef(() => CasesModule),
    forwardRef(() => CaseChatModule),
  ],
  controllers: [PublicConsultationsController],
  providers: [],
  exports: [],
})
export class PublicModule {}
