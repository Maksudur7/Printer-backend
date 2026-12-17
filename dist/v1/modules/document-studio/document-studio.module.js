"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DocumentStudioModule = void 0;
const common_1 = require("@nestjs/common");
const document_studio_controller_1 = require("./document-studio.controller");
const document_studio_service_1 = require("./document-studio.service");
const customer_module_1 = require("../customer/customer.module");
const print_gateway_module_1 = require("../print-gateway/print-gateway.module");
let DocumentStudioModule = class DocumentStudioModule {
};
exports.DocumentStudioModule = DocumentStudioModule;
exports.DocumentStudioModule = DocumentStudioModule = __decorate([
    (0, common_1.Module)({
        imports: [customer_module_1.CustomerModule, print_gateway_module_1.PrintGatewayModule],
        controllers: [document_studio_controller_1.DocumentStudioController],
        providers: [document_studio_service_1.DocumentStudioService],
        exports: [document_studio_service_1.DocumentStudioService],
    })
], DocumentStudioModule);
//# sourceMappingURL=document-studio.module.js.map