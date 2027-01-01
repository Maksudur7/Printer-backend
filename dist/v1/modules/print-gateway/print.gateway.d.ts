import { OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { StorageService } from '../../shared/storage/storage.service';
export declare class PrintGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
    private readonly prisma;
    private readonly storage?;
    server: Server;
    private readonly logger;
    private kioskSockets;
    private pendingAcks;
    constructor(prisma: PrismaService, storage?: StorageService | undefined);
    afterInit(server: Server): void;
    private authenticate;
    handleConnection(client: Socket): void;
    private safeRelPath;
    private ownedJob;
    private isDuplicate;
    dispatchIfPaid(job: any, relPath: string, serviceType: string): Promise<void>;
    dispatchTemplateRender(jobId: string): Promise<boolean>;
    dispatchTemplateRenderByOrder(orderId: string): Promise<boolean>;
    private endSessions;
    handleDisconnect(client: Socket): void;
    handleRegister(data: {
        deviceId: string;
        name?: string;
        printers: any[];
        softwareVersion?: string;
    }, client: Socket): Promise<void>;
    handlePrinters(data: {
        deviceId: string;
        printers: any[];
        softwareVersion?: string;
    }, client: Socket): Promise<{
        success: boolean;
        deviceId: any;
        synced: number;
    } | {
        success: boolean;
        error: any;
    }>;
    handlePrintStatus(data: {
        orderId: string;
        status: string;
        deviceId: string;
    }, client: Socket): Promise<{
        success: boolean;
        duplicate: boolean;
    } | undefined>;
    private textReady;
    handlePhotoJobProcessed(data: {
        jobId: string;
        token?: string;
        processedImagePath?: string;
        sheetImagePath?: string;
        thumbnailPath?: string;
        needsReview?: boolean;
        reviewReasons?: string[];
        status?: string;
    }, client: Socket): Promise<void>;
    handlePhotoJobFailed(data: {
        jobId: string;
        token?: string;
        error?: string;
    }, client: Socket): Promise<void>;
    handleDesignRendered(data: {
        jobId: string;
        token?: string;
        printFilePath?: string;
        previewImagePath?: string;
    }, client: Socket): Promise<void>;
    handleDesignRenderFailed(data: {
        jobId: string;
        token?: string;
        error?: string;
    }, client: Socket): Promise<void>;
    handleDocumentRendered(data: {
        jobId: string;
        token?: string;
        outputFilePath?: string;
        pageCount?: number;
    }, client: Socket): Promise<void>;
    handleDocumentRenderFailed(data: {
        jobId: string;
        token?: string;
        error?: string;
    }, client: Socket): Promise<void>;
    handleTemplateRendered(data: {
        jobId: string;
        token?: string;
        slug?: string;
        printFilePath?: string;
        outputFilePath?: string;
        format?: string;
        paper?: string;
        orientation?: string;
    }, client: Socket): Promise<void>;
    handleTemplateRenderFailed(data: {
        jobId: string;
        token?: string;
        error?: string;
    }, client: Socket): Promise<void>;
    handlePrintCompleted(data: {
        jobId?: string;
        orderId?: string;
        token?: string;
        serviceType?: string;
        status?: string;
    }, client: Socket): Promise<{
        success: boolean;
        duplicate: boolean;
    } | undefined>;
    handlePrintFailed(data: {
        jobId?: string;
        orderId?: string;
        token?: string;
        serviceType?: string;
        status?: string;
        error?: string;
        needsCheck?: boolean;
    }, client: Socket): Promise<{
        success: boolean;
        duplicate: boolean;
    } | {
        success: boolean;
        duplicate?: undefined;
    } | undefined>;
    handleSyncJob(data: {
        id: string;
        token: string;
        type: string;
        customer_phone?: string;
        customer_name?: string;
        data?: any;
        file_paths?: any;
        status?: string;
        created_at?: string;
        deviceId?: string;
    }, client: Socket): Promise<void>;
    emitToKiosk(deviceId: string, event: string, payload: any): boolean;
    handlePrintAck(data: {
        orderId: string;
    }, client: Socket): Promise<{
        success: boolean;
        duplicate: boolean;
    } | {
        success: boolean;
        duplicate?: undefined;
    }>;
    sendPrintJob(deviceId: string, orderData: any): boolean;
    isKioskOnline(deviceId: string): boolean;
    getOnlineKiosks(): string[];
}
