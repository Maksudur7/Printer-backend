import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsNumber,
  IsEnum,
  IsBoolean,
  IsIn,
  Matches,
  Min,
  Max,
  MaxLength,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { BD_PHONE_PATTERN, transformBdPhone } from '../../../common/utils/phone.util';
import { PaperType } from '@prisma/client';
import {
  PHOTO_PRESETS,
  PHOTO_TYPES,
  BACKDROP_STYLES,
  PHOTO_PAPERS,
} from '../studio-pricing';

export class CreatePhotoJobDto {
  @IsNotEmpty({ message: 'কিওস্ক আইডি প্রদান করা আবশ্যক' })
  @IsString()
  kioskId: string;

  // +880 / spaces / Bengali digits accepted, stored as 01XXXXXXXXX.
  @IsOptional()
  @Transform(transformBdPhone)
  @Matches(BD_PHONE_PATTERN, { message: 'সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন' })
  phone?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @Matches(/^#[0-9A-Fa-f]{6}$/, { message: 'bgColor must be a #RRGGBB hex color' })
  bgColor?: string = '#FFFFFF';

  @IsOptional()
  @IsString()
  layoutPreset?: string;

  @IsOptional()
  @IsString()
  govtPreset?: string;

  @IsOptional()
  // Built-in names, or an uploaded suit as "custom-<uuid>".
  @Matches(/^(none|male_blazer|female_blazer|blazer|sharee|panjabi|custom-[0-9a-f-]{36})$/)
  suitType?: string;

  @IsOptional()
  @IsString()
  photoCategory?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  customWidthMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  customHeightMm?: number;

  @IsOptional()
  @IsString()
  sheetSize?: string;

  @IsOptional()
  @Transform(({ value }) =>
    value === undefined ? value : value === true || value === 'true',
  )
  @IsBoolean()
  autoCorrect?: boolean = true;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-50)
  @Max(50)
  brightness?: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-50)
  @Max(50)
  contrast?: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-50)
  @Max(50)
  saturation?: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-50)
  @Max(50)
  sharpness?: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-50)
  @Max(50)
  smoothing?: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  copyCount?: number = 1;

  @IsOptional()
  @IsEnum(PaperType)
  paperType?: PaperType = PaperType.GLOSSY;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  unitPrice?: number = 20.0;

  @IsOptional()
  @IsString()
  printerName?: string;

  // ── Frontend photo-studio vocabulary ──────────────────────────────
  // Mapped to govtPreset/layoutPreset/photoCategory/Order.paperSize and
  // forwarded to the agent in dispatch settings (see studio-pricing.ts
  // resolvePhotoOrderSettings).
  @IsOptional()
  @IsIn(PHOTO_PRESETS as unknown as string[])
  preset?: string;

  @IsOptional()
  @IsIn(PHOTO_TYPES as unknown as string[])
  photoType?: string;

  @IsOptional()
  @IsIn(BACKDROP_STYLES as unknown as string[])
  backdropStyle?: string;

  @IsOptional()
  @IsIn(PHOTO_PAPERS as unknown as string[])
  paper?: string;

  /** 'true' when the upload is a hand-touched final photo that must be
   *  printed as-is, without another AI pass. */
  @IsOptional()
  @IsIn(['true', 'false'])
  preEdited?: string;

  /** 'true' when the AI flagged the preview the customer approved: it then
   *  waits for staff instead of printing. */
  @IsOptional()
  @IsIn(['true', 'false'])
  needsReview?: string;

  /** The unprocessed crop behind a flagged preview, as a JPEG data URL. */
  @IsOptional()
  @IsString()
  restoreImage?: string;

  /** Idempotency key (or Idempotency-Key header): retry returns the
   *  original result instead of creating a duplicate. */
  @IsOptional()
  @IsString()
  @MaxLength(128)
  clientRequestId?: string;
}
