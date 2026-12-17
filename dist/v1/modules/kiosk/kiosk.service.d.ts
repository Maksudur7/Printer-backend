import { CreateKioskDto } from './dto/create-kiosk.dto';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { UpdateKioskStatusDto } from './dto/update-kiosk.dto';
import { KioskStatus } from '@prisma/client';
export declare function publicKiosk<T extends Record<string, any>>(kiosk: T): Omit<T, 'apiSecret' | 'wifiPassword'>;
export declare class KioskService {
    private prisma;
    constructor(prisma: PrismaService);
    create(createKioskDto: CreateKioskDto): Promise<{
        apiSecret: string;
    }>;
    updateHeartbeat(deviceId: string): Promise<Omit<any, "apiSecret" | "wifiPassword">>;
    updateNetwork(deviceId: string, networkDto: any): Promise<Omit<any, "apiSecret" | "wifiPassword">>;
    updateStatus(deviceId: string, updateDto: UpdateKioskStatusDto): Promise<Omit<any, "apiSecret" | "wifiPassword">>;
    adminToggleStatus(deviceId: string, status: KioskStatus): Promise<Omit<any, "apiSecret" | "wifiPassword">>;
    getDashboardStats(): Promise<{
        totalDevices: any;
        onlineCount: any;
        errorCount: any;
        totalRevenue: any;
        devices: any;
    }>;
    findAll(): Promise<any>;
    findOne(deviceId: string): Promise<Omit<any, "apiSecret" | "wifiPassword">>;
    remove(deviceId: string): Promise<any>;
    updateInfo(deviceId: string, data: {
        name?: string;
        location?: string;
    }): Promise<Omit<any, "apiSecret" | "wifiPassword">>;
    rotateSecret(deviceId: string): Promise<{
        apiSecret: string;
    }>;
}
