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
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.UpdateSettingsDto = void 0;
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const client_1 = require("@prisma/client");
const studio_pricing_1 = require("../studio-pricing");
class UpdateSettingsDto {
    bgColor;
    layoutPreset;
    govtPreset;
    suitType;
    photoCategory;
    customWidthMm;
    customHeightMm;
    sheetSize;
    autoCorrect;
    brightness;
    contrast;
    saturation;
    sharpness;
    smoothing;
    copyCount;
    paperType;
    printerName;
    triggerProcess = true;
    preset;
    photoType;
    backdropStyle;
    paper;
}
exports.UpdateSettingsDto = UpdateSettingsDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^#[0-9A-Fa-f]{6}$/, { message: 'bgColor must be a #RRGGBB hex color' }),
    __metadata("design:type", String)
], UpdateSettingsDto.prototype, "bgColor", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UpdateSettingsDto.prototype, "layoutPreset", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UpdateSettingsDto.prototype, "govtPreset", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['none', 'male_blazer', 'female_blazer', 'blazer', 'sharee', 'panjabi']),
    __metadata("design:type", String)
], UpdateSettingsDto.prototype, "suitType", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UpdateSettingsDto.prototype, "photoCategory", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], UpdateSettingsDto.prototype, "customWidthMm", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], UpdateSettingsDto.prototype, "customHeightMm", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UpdateSettingsDto.prototype, "sheetSize", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UpdateSettingsDto.prototype, "autoCorrect", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(-50),
    (0, class_validator_1.Max)(50),
    __metadata("design:type", Number)
], UpdateSettingsDto.prototype, "brightness", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(-50),
    (0, class_validator_1.Max)(50),
    __metadata("design:type", Number)
], UpdateSettingsDto.prototype, "contrast", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(-50),
    (0, class_validator_1.Max)(50),
    __metadata("design:type", Number)
], UpdateSettingsDto.prototype, "saturation", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(-50),
    (0, class_validator_1.Max)(50),
    __metadata("design:type", Number)
], UpdateSettingsDto.prototype, "sharpness", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(-50),
    (0, class_validator_1.Max)(50),
    __metadata("design:type", Number)
], UpdateSettingsDto.prototype, "smoothing", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], UpdateSettingsDto.prototype, "copyCount", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(client_1.PaperType),
    __metadata("design:type", typeof (_a = typeof client_1.PaperType !== "undefined" && client_1.PaperType) === "function" ? _a : Object)
], UpdateSettingsDto.prototype, "paperType", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UpdateSettingsDto.prototype, "printerName", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(({ value }) => value === undefined ? value : value === true || value === 'true'),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UpdateSettingsDto.prototype, "triggerProcess", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(studio_pricing_1.PHOTO_PRESETS),
    __metadata("design:type", String)
], UpdateSettingsDto.prototype, "preset", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(studio_pricing_1.PHOTO_TYPES),
    __metadata("design:type", String)
], UpdateSettingsDto.prototype, "photoType", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(studio_pricing_1.BACKDROP_STYLES),
    __metadata("design:type", String)
], UpdateSettingsDto.prototype, "backdropStyle", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(studio_pricing_1.PHOTO_PAPERS),
    __metadata("design:type", String)
], UpdateSettingsDto.prototype, "paper", void 0);
//# sourceMappingURL=update-settings.dto.js.map