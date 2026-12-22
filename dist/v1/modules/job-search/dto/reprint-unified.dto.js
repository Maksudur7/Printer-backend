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
exports.ReprintUnifiedDto = void 0;
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
class ReprintUnifiedDto {
    token;
    kioskId;
    copyCount = 1;
    paperType;
    printerName;
    clientRequestId;
}
exports.ReprintUnifiedDto = ReprintUnifiedDto;
__decorate([
    (0, class_validator_1.IsNotEmpty)({ message: 'টোকেন আবশ্যক' }),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ReprintUnifiedDto.prototype, "token", void 0);
__decorate([
    (0, class_validator_1.IsNotEmpty)({ message: 'কিওস্ক আইডি আবশ্যক' }),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ReprintUnifiedDto.prototype, "kioskId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10000),
    __metadata("design:type", Number)
], ReprintUnifiedDto.prototype, "copyCount", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['GLOSSY', 'MATTE', 'PLAIN']),
    __metadata("design:type", String)
], ReprintUnifiedDto.prototype, "paperType", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ReprintUnifiedDto.prototype, "printerName", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(128),
    __metadata("design:type", String)
], ReprintUnifiedDto.prototype, "clientRequestId", void 0);
//# sourceMappingURL=reprint-unified.dto.js.map