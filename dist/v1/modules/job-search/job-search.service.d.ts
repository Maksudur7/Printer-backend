import { PrismaService } from '../../shared/prisma/prisma.service';
import { PhotoStudioService } from '../photo-studio/photo-studio.service';
import { DesignStudioService } from '../design-studio/design-studio.service';
import { DocumentStudioService } from '../document-studio/document-studio.service';
import { TemplateStudioService } from '../template-studio/template-studio.service';
import { CustomerService } from '../customer/customer.service';
import { ReprintUnifiedDto } from './dto/reprint-unified.dto';
import { OtpService } from './otp.service';
export declare class JobSearchService {
    private readonly prisma;
    private readonly photoStudioService;
    private readonly designStudioService;
    private readonly documentStudioService;
    private readonly templateStudioService;
    private readonly customerService;
    private readonly otp?;
    private readonly logger;
    constructor(prisma: PrismaService, photoStudioService: PhotoStudioService, designStudioService: DesignStudioService, documentStudioService: DocumentStudioService, templateStudioService: TemplateStudioService, customerService: CustomerService, otp?: OtpService | undefined);
    search(query: string, auth?: {
        pin?: string;
        token?: string;
    }): Promise<{
        type: string;
        serviceType: string;
        job: any;
        token?: undefined;
        customer?: undefined;
    } | {
        type: string;
        customer: any;
    }>;
    private requirePhoneAuth;
    private sanitizeJob;
    private searchByToken;
    private searchByPhone;
    reprint(dto: ReprintUnifiedDto): Promise<{
        success: boolean;
        message: string;
        reprintCount: any;
        orderId: string;
        requiresPayment: boolean;
        totalAmount: number;
        job: any;
    }>;
}
