"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.JobSearchModule = void 0;
const common_1 = require("@nestjs/common");
const job_search_controller_1 = require("./job-search.controller");
const job_search_service_1 = require("./job-search.service");
const otp_service_1 = require("./otp.service");
const photo_studio_module_1 = require("../photo-studio/photo-studio.module");
const design_studio_module_1 = require("../design-studio/design-studio.module");
const document_studio_module_1 = require("../document-studio/document-studio.module");
const template_studio_module_1 = require("../template-studio/template-studio.module");
const customer_module_1 = require("../customer/customer.module");
let JobSearchModule = class JobSearchModule {
};
exports.JobSearchModule = JobSearchModule;
exports.JobSearchModule = JobSearchModule = __decorate([
    (0, common_1.Module)({
        imports: [
            photo_studio_module_1.PhotoStudioModule,
            design_studio_module_1.DesignStudioModule,
            document_studio_module_1.DocumentStudioModule,
            template_studio_module_1.TemplateStudioModule,
            customer_module_1.CustomerModule,
        ],
        controllers: [job_search_controller_1.JobSearchController],
        providers: [job_search_service_1.JobSearchService, otp_service_1.OtpService],
        exports: [job_search_service_1.JobSearchService],
    })
], JobSearchModule);
//# sourceMappingURL=job-search.module.js.map