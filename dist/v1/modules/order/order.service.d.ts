import { PrismaService } from '../../shared/prisma/prisma.service';
import { UpdateOrderDto } from './dto/update-order.dto';
import { PrintGateway } from '../print-gateway/print.gateway';
import { Order } from '@prisma/client';
import { StorageService } from '../../shared/storage/storage.service';
import 'multer';
export interface CreateOrderInput {
    kioskId: string;
    userId?: string;
    userEmail?: string;
    userPhone?: string;
    pageCount?: string | number;
    copyCount?: string | number;
    isColor?: string | boolean;
    isDuplex?: string | boolean;
    orientation?: string;
    paperSize?: string;
    fitMode?: string;
    [key: string]: any;
}
export declare class OrderService {
    private readonly prisma;
    private readonly printGateway;
    private readonly storage?;
    private readonly logger;
    constructor(prisma: PrismaService, printGateway: PrintGateway, storage?: StorageService | undefined);
    private signedFileUrl;
    assertDownloadAllowed(filename: string, auth: {
        kioskDeviceId?: string | null;
        isAdmin?: boolean;
    }): Promise<void>;
    private selectPrinter;
    createOrder(data: CreateOrderInput, file?: Express.Multer.File): Promise<Order>;
    getPendingOrders(kioskId: string): Promise<Order[]>;
    findAll(page?: number, limit?: number): Promise<Order[]>;
    findOne(id: string): Promise<any>;
    update(id: string, updateOrderDto: UpdateOrderDto): Promise<Order>;
    remove(id: string): Promise<Order>;
}
