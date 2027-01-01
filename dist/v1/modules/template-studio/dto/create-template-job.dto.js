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
exports.ReprintTemplateJobDto = exports.CreateTemplateJobDto = void 0;
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const phone_util_1 = require("../../../common/utils/phone.util");
class CreateTemplateJobDto {
    kioskId;
    slug;
    values;
    phone;
    name;
    copyCount = 1;
    isColor = false;
    clientRequestId;
}
exports.CreateTemplateJobDto = CreateTemplateJobDto;
__decorate([
    (0, class_validator_1.IsNotEmpty)({ message: 'কিওস্ক আইডি আবশ্যক' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(128),
    __metadata("design:type", String)
], CreateTemplateJobDto.prototype, "kioskId", void 0);
__decorate([
    (0, class_validator_1.IsNotEmpty)({ message: 'টেমপ্লেট বেছে নিন' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], CreateTemplateJobDto.prototype, "slug", void 0);
__decorate([
    (0, class_validator_1.IsObject)({ message: 'সঠিক তথ্য দিন' }),
    __metadata("design:type", Object)
], CreateTemplateJobDto.prototype, "values", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(phone_util_1.transformBdPhone),
    (0, class_validator_1.Matches)(phone_util_1.BD_PHONE_PATTERN, { message: 'সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন' }),
    __metadata("design:type", String)
], CreateTemplateJobDto.prototype, "phone", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], CreateTemplateJobDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(1000),
    __metadata("design:type", Number)
], CreateTemplateJobDto.prototype, "copyCount", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateTemplateJobDto.prototype, "isColor", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(128),
    __metadata("design:type", String)
], CreateTemplateJobDto.prototype, "clientRequestId", void 0);
class ReprintTemplateJobDto {
    kioskId;
    copyCount;
    clientRequestId;
}
exports.ReprintTemplateJobDto = ReprintTemplateJobDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(128),
    __metadata("design:type", String)
], ReprintTemplateJobDto.prototype, "kioskId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(1000),
    __metadata("design:type", Number)
], ReprintTemplateJobDto.prototype, "copyCount", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(128),
    __metadata("design:type", String)
], ReprintTemplateJobDto.prototype, "clientRequestId", void 0);
//# sourceMappingURL=create-template-job.dto.js.map