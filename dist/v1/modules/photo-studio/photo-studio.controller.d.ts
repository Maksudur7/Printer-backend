import type { Response } from 'express';
import { PhotoStudioService } from './photo-studio.service';
import { CreatePhotoJobDto } from './dto/create-photo-job.dto';
import { ReprintPhotoJobDto } from './dto/reprint-photo-job.dto';
import { UpdateSettingsDto } from './dto/update-settings.dto';
export declare class PhotoStudioController {
    private readonly photoStudioService;
    constructor(photoStudioService: PhotoStudioService);
    upload(file: Express.Multer.File, dto: CreatePhotoJobDto): Promise<{
        success: boolean;
        totalAmount: number;
        jobId: any;
        token: any;
        orderId: any;
        customer: any;
        job: any;
    }>;
    uploadOutput(jobId: string, file: Express.Multer.File, kind: string | undefined, needsReview: string | undefined, req: any): Promise<{
        success: boolean;
        jobId: string;
        kind: string;
        path: string;
        status: any;
        needsReview: boolean;
        downloadUrl: string | null;
    }>;
    listNeedsReview(req: any): Promise<{
        jobs: any;
        count: any;
    }>;
    approveReviewJob(jobId: string, req: any): Promise<{
        success: boolean;
        alreadyApproved: boolean;
        dispatched: boolean;
        status: any;
        job: {
            id: any;
            token: any;
            status: any;
            kioskId: any;
            preset: any;
            layoutPreset: any;
            copyCount: any;
            unitPrice: any;
            totalAmount: any;
            paperType: any;
            customerName: any;
            customerPhone: any;
            orderId: any;
            orderNumber: any;
            paymentStatus: any;
            printStatus: any;
            previewUrl: string | null;
            processedUrl: string | null;
            sheetUrl: string | null;
            originalUrl: string | null;
            createdAt: any;
            updatedAt: any;
        };
        queued?: undefined;
        awaitingPayment?: undefined;
        alreadyPrinted?: undefined;
    } | {
        success: boolean;
        alreadyApproved: boolean;
        dispatched: boolean;
        queued: boolean;
        awaitingPayment: boolean;
        alreadyPrinted: boolean;
        status: any;
        job: {
            id: any;
            token: any;
            status: any;
            kioskId: any;
            preset: any;
            layoutPreset: any;
            copyCount: any;
            unitPrice: any;
            totalAmount: any;
            paperType: any;
            customerName: any;
            customerPhone: any;
            orderId: any;
            orderNumber: any;
            paymentStatus: any;
            printStatus: any;
            previewUrl: string | null;
            processedUrl: string | null;
            sheetUrl: string | null;
            originalUrl: string | null;
            createdAt: any;
            updatedAt: any;
        };
    }>;
    rejectReviewJob(jobId: string, reason: string | undefined, req: any): Promise<{
        success: boolean;
        alreadyRejected: boolean;
        status: any;
        refundRequired: boolean;
        job: {
            id: any;
            token: any;
            status: any;
            kioskId: any;
            preset: any;
            layoutPreset: any;
            copyCount: any;
            unitPrice: any;
            totalAmount: any;
            paperType: any;
            customerName: any;
            customerPhone: any;
            orderId: any;
            orderNumber: any;
            paymentStatus: any;
            printStatus: any;
            previewUrl: string | null;
            processedUrl: string | null;
            sheetUrl: string | null;
            originalUrl: string | null;
            createdAt: any;
            updatedAt: any;
        };
    }>;
    triggerProcess(jobId: string): Promise<{
        success: boolean;
        message: string;
        jobId: any;
        status: string;
    }>;
    getJobById(jobId: string): Promise<any>;
    getJobByToken(token: string): Promise<any>;
    reprint(token: string, dto: ReprintPhotoJobDto): Promise<{
        success: boolean;
        message: string;
        reprintCount: any;
        orderId: any;
        requiresPayment: boolean;
        totalAmount: number;
        job: any;
    }>;
    updateSettings(jobId: string, dto: UpdateSettingsDto): Promise<{
        success: boolean;
        message: string;
        job: any;
    }>;
    aiHealth(): Promise<any>;
    aiProcess(file: Express.Multer.File, res: Response, bg_color_hex?: string, backdrop_style?: string, suit_type?: string, target_width_px?: string, target_height_px?: string, auto_retouch?: string, brightness?: string, contrast?: string, warmth?: string, sharpness?: string, response_format?: string, preset?: string, photo_type?: string, copies?: string, paper?: string, include_debug?: string, kioskId?: string, deviceId?: string): Promise<void>;
    detectFace(file: Express.Multer.File): Promise<any>;
    composeSheet(file: Express.Multer.File, layoutJson?: string, drawBorder?: string): Promise<{
        success: boolean;
        sheetUrl: string;
        pdfUrl: string;
        widthPx: number;
        heightPx: number;
        dpi: number;
    }>;
}
