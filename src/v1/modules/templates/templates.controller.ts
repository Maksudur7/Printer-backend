import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { TemplatesService } from './templates.service';
import {
  CreateTemplateDto,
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
  ) {
    const admin = this.assertAdminView(req, includeInactive, active);
    return this.templatesService.list({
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

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post(':id/duplicate')
  duplicate(@Param('id') id: string) {
    return this.templatesService.duplicate(id);
  }
}
