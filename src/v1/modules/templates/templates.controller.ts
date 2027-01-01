import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { CUSTOMER_STEP } from '../../common/client-ip';
import { TemplatesService } from './templates.service';
import {
  CreateTemplateDto,
  FeaturedTemplateDto,
  ImportTemplatesDto,
  UpdateTemplateDto,
} from './dto/template.dto';
import {
  JwtAuthGuard,
  OptionalAdminGuard,
} from '../../shared/guards/jwt-auth.guard';
import { parseBooleanQuery } from './templates.util';
import { RolesGuard, Roles } from '../../shared/guards/roles.guard';

// Public read (active templates only); writes are admin-only, same
// JwtAuthGuard + RolesGuard pattern as config/customer/kiosk modules.
// Admins may widen the list/categories with ?includeInactive=true (and
// narrow with ?active=true|false) and fetch any row via GET admin/:id —
// inactive drafts included. Route order matters: literal segments
// (categories, export/all, admin/:id, import) are declared before the
// :slug / :id parameter routes.
@Controller('v1/templates')
export class TemplatesController {
  constructor(private readonly templatesService: TemplatesService) {}

  @UseGuards(OptionalAdminGuard)
  @Header('Cache-Control', 'public, max-age=300, stale-while-revalidate=600')
  @Get()
  list(
    @Req() req: any,
    @Query('category') category?: string,
    @Query('subcategory') subcategory?: string,
    @Query('language') language?: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('includeInactive') includeInactive?: string,
    @Query('active') active?: string,
    @Query('kind') kind?: string,
  ) {
    const admin = this.assertAdminView(req, includeInactive, active);
    return this.templatesService.list({
      kind,
      category,
      subcategory,
      language,
      q,
      page,
      limit,
      includeInactive: admin && parseBooleanQuery(includeInactive),
      active: admin ? parseBooleanQuery(active) : undefined,
    });
  }

  @Header('Cache-Control', 'public, max-age=300, stale-while-revalidate=600')
  @Get('picks')
  picks(@Query('kind') kind?: string, @Query('language') language?: string) {
    return this.templatesService.picks(String(kind ?? ''), language);
  }

  @UseGuards(OptionalAdminGuard)
  @Get('categories')
  categories(
    @Req() req: any,
    @Query('includeInactive') includeInactive?: string,
  ) {
    const admin = this.assertAdminView(req, includeInactive);
    return this.templatesService.categories(
      Boolean(admin && parseBooleanQuery(includeInactive)),
    );
  }

  /** includeInactive / active=false are admin views: without a verified
   *  admin JWT they are refused, never silently downgraded. */
  private assertAdminView(
    req: any,
    includeInactive?: string,
    active?: string,
  ): boolean {
    const wantsAdminView =
      parseBooleanQuery(includeInactive) === true ||
      parseBooleanQuery(active) === false;
    if (wantsAdminView && !req?.user) {
      throw new ForbiddenException(
        'includeInactive requires an admin login',
      );
    }
    return Boolean(req?.user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('admin/:id')
  getById(@Param('id') id: string) {
    return this.templatesService.getById(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get('export/all')
  exportAll() {
    return this.templatesService.exportAll();
  }

  @Get(':slug')
  getBySlug(@Param('slug') slug: string) {
    return this.templatesService.getBySlug(slug);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post()
  create(@Body() dto: CreateTemplateDto) {
    return this.templatesService.create(dto);
  }

  // Admin asset upload: multipart file (PNG/JPG/PDF/SVG/HTML/JSON,
  // max 20MB) + title/category/subcategory/paper/fields(JSON string).
  // Creates an inactive template by default; activate via PUT :id.
  // Public: customers add their own photo to a design template. Small,
  // re-encoded JPEG only; rate-limited per client.
  @Throttle(CUSTOMER_STEP)
  @Post('photo')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 15 * 1024 * 1024 } }))
  uploadPhoto(@UploadedFile() file: Express.Multer.File) {
    return this.templatesService.uploadPhoto(file);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }),
  )
  uploadAsset(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: Record<string, unknown>,
  ) {
    return this.templatesService.uploadAsset(file, body);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post('import')
  importMany(@Body() dto: ImportTemplatesDto) {
    return this.templatesService.importMany(dto.templates);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateTemplateDto) {
    return this.templatesService.update(id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.templatesService.remove(id);
  }

  // Admin featured pin: { featured: true|false } — featured list first.
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Patch(':id/featured')
  setFeatured(@Param('id') id: string, @Body() dto: FeaturedTemplateDto) {
    return this.templatesService.setFeatured(id, dto?.featured);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post(':id/duplicate')
  duplicate(@Param('id') id: string) {
    return this.templatesService.duplicate(id);
  }
}
