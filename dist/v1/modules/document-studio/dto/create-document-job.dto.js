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
exports.CreateDocumentJobDto = void 0;
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const phone_util_1 = require("../../../common/utils/phone.util");
const client_1 = require("@prisma/client");
class CreateDocumentJobDto {
    kioskId;
    phone;
    name;
    docType;
    docData;
    pageCount = 1;
    copyCount = 1;
    isColor = false;
    paperSize = 'A4';
    unitPrice = 5.0;
    clientRequestId;
}
exports.CreateDocumentJobDto = CreateDocumentJobDto;
__decorate([
    (0, class_validator_1.IsNotEmpty)({ message: 'কিওস্ক আইডি আবশ্যক' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(128),
    __metadata("design:type", String)
], CreateDocumentJobDto.prototype, "kioskId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(phone_util_1.transformBdPhone),
    (0, class_validator_1.Matches)(phone_util_1.BD_PHONE_PATTERN, { message: 'সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন' }),
    __metadata("design:type", String)
], CreateDocumentJobDto.prototype, "phone", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], CreateDocumentJobDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsNotEmpty)({ message: 'ডকুমেন্ট টাইপ আবশ্যক' }),
    (0, class_validator_1.IsEnum)(client_1.DocumentType, { message: 'সঠিক ডকুমেন্ট টাইপ দিন' }),
    __metadata("design:type", String)
], CreateDocumentJobDto.prototype, "docType", void 0);
__decorate([
    (0, class_validator_1.IsObject)({ message: 'সঠিক ডাটা দিন' }),
    __metadata("design:type", Object)
], CreateDocumentJobDto.prototype, "docData", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(500),
    __metadata("design:type", Number)
], CreateDocumentJobDto.prototype, "pageCount", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10000),
    __metadata("design:type", Number)
], CreateDocumentJobDto.prototype, "copyCount", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateDocumentJobDto.prototype, "isColor", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], CreateDocumentJobDto.prototype, "paperSize", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], CreateDocumentJobDto.prototype, "unitPrice", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(128),
    __metadata("design:type", String)
], CreateDocumentJobDto.prototype, "clientRequestId", void 0);
//# sourceMappingURL=create-document-job.dto.js.map