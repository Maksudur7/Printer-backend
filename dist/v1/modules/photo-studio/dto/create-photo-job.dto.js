"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CreatePhotoJobDto = void 0;
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const phone_util_1 = require("../../../common/utils/phone.util");
const client_1 = require("@prisma/client");
const studio_pricing_1 = require("../studio-pricing");
class CreatePhotoJobDto {
    kioskId;
    phone;
    name;
    bgColor = '#FFFFFF';
    layoutPreset;
    govtPreset;
    suitType;
    photoCategory;
    customWidthMm;
    customHeightMm;
    sheetSize;
    autoCorrect = true;
    brightness = 0;
    contrast = 0;
    saturation = 0;
    sharpness = 0;
    smoothing = 0;
    copyCount = 1;
    paperType = client_1.PaperType.GLOSSY;
    unitPrice = 20.0;
    printerName;
    preset;
    photoType;
    backdropStyle;
    paper;
    preEdited;
    needsReview;
    restoreImage;
    clientRequestId;
}
exports.CreatePhotoJobDto = CreatePhotoJobDto;
__decorate([
    (0, class_validator_1.IsNotEmpty)({ message: 'কিওস্ক আইডি প্রদান করা আবশ্যক' }),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "kioskId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(phone_util_1.transformBdPhone),
    (0, class_validator_1.Matches)(phone_util_1.BD_PHONE_PATTERN, { message: 'সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন' }),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "phone", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^#[0-9A-Fa-f]{6}$/, { message: 'bgColor must be a #RRGGBB hex color' }),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "bgColor", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "layoutPreset", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "govtPreset", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^(none|male_blazer|female_blazer|blazer|sharee|panjabi|custom-[0-9a-f-]{36})$/),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "suitType", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "photoCategory", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], CreatePhotoJobDto.prototype, "customWidthMm", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], CreatePhotoJobDto.prototype, "customHeightMm", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "sheetSize", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(({ value }) => value === undefined ? value : value === true || value === 'true'),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreatePhotoJobDto.prototype, "autoCorrect", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(-50),
    (0, class_validator_1.Max)(50),
    __metadata("design:type", Number)
], CreatePhotoJobDto.prototype, "brightness", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(-50),
    (0, class_validator_1.Max)(50),
    __metadata("design:type", Number)
], CreatePhotoJobDto.prototype, "contrast", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(-50),
    (0, class_validator_1.Max)(50),
    __metadata("design:type", Number)
], CreatePhotoJobDto.prototype, "saturation", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(-50),
    (0, class_validator_1.Max)(50),
    __metadata("design:type", Number)
], CreatePhotoJobDto.prototype, "sharpness", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(-50),
    (0, class_validator_1.Max)(50),
    __metadata("design:type", Number)
], CreatePhotoJobDto.prototype, "smoothing", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], CreatePhotoJobDto.prototype, "copyCount", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(client_1.PaperType),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "paperType", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], CreatePhotoJobDto.prototype, "unitPrice", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "printerName", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(studio_pricing_1.PHOTO_PRESETS),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "preset", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(studio_pricing_1.PHOTO_TYPES),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "photoType", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(studio_pricing_1.BACKDROP_STYLES),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "backdropStyle", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(studio_pricing_1.PHOTO_PAPERS),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "paper", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['true', 'false']),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "preEdited", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['true', 'false']),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "needsReview", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "restoreImage", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(128),
    __metadata("design:type", String)
], CreatePhotoJobDto.prototype, "clientRequestId", void 0);
//# sourceMappingURL=create-photo-job.dto.js.map