import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

// Deep validation of fields/body/margins lives in templates.util.ts
// (validateTemplateInput); these DTOs only shape the payload for the global
// ValidationPipe (whitelist + forbidNonWhitelisted).
export class CreateTemplateDto {
  @IsString() @MaxLength(160) slug: string;
  @IsString() category: string;
  @IsString() subcategory: string;
  @IsOptional() @IsString() language?: string;
  @IsString() @MaxLength(200) title: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsArray() fields: unknown[];
  @IsString() body: string;
  @IsOptional() @IsString() style?: string;
  @IsOptional() @IsString() paper?: string;
  @IsOptional() @IsString() orientation?: string;
  @IsOptional() @IsObject() margins?: Record<string, number>;
  @IsOptional() @IsString() font?: string;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsBoolean() featured?: boolean;
  @IsOptional() @IsInt() @Min(1) version?: number;
  @IsOptional() @IsString() source?: string;
}

export class UpdateTemplateDto {
  @IsOptional() @IsString() @MaxLength(160) slug?: string;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsString() subcategory?: string;
  @IsOptional() @IsString() language?: string;
  @IsOptional() @IsString() @MaxLength(200) title?: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @IsArray() fields?: unknown[];
  @IsOptional() @IsString() body?: string;
  @IsOptional() @IsString() style?: string;
  @IsOptional() @IsString() paper?: string;
  @IsOptional() @IsString() orientation?: string;
  @IsOptional() @IsObject() margins?: Record<string, number>;
  @IsOptional() @IsString() font?: string;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsBoolean() featured?: boolean;
  @IsOptional() @IsInt() @Min(1) version?: number;
  @IsOptional() @IsString() source?: string;
}

export class FeaturedTemplateDto {
  @IsBoolean() featured: boolean;
}

export class ImportTemplatesDto {
  // Bulk upsert by slug. Send in chunks: the JSON body limit applies, so
  // ~25-50 full templates per request; the seed script imports the whole
  // library directly through Prisma.
  @IsArray()
  @ArrayMaxSize(500)
  templates: Record<string, unknown>[];
}
