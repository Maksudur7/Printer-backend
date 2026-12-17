import { Module } from '@nestjs/common';
import { JobSearchController } from './job-search.controller';
import { JobSearchService } from './job-search.service';
import { OtpService } from './otp.service';
import { PhotoStudioModule } from '../photo-studio/photo-studio.module';
import { DesignStudioModule } from '../design-studio/design-studio.module';
import { DocumentStudioModule } from '../document-studio/document-studio.module';
import { TemplateStudioModule } from '../template-studio/template-studio.module';
import { CustomerModule } from '../customer/customer.module';

@Module({
  imports: [
    PhotoStudioModule,
    DesignStudioModule,
    DocumentStudioModule,
    TemplateStudioModule,
    CustomerModule,
  ],
  controllers: [JobSearchController],
  providers: [JobSearchService, OtpService],
  exports: [JobSearchService],
})
export class JobSearchModule {}
