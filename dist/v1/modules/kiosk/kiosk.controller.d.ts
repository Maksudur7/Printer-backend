import { KioskService } from './kiosk.service';
import { CreateKioskDto } from './dto/create-kiosk.dto';
import { UpdateKioskStatusDto } from './dto/update-kiosk.dto';
import { KioskStatus } from '@prisma/client';
export declare class KioskController {
    private readonly kioskService;
    constructor(kioskService: KioskService);
    create(createKioskDto: CreateKioskDto): Promise<{
        apiSecret: string;
    }>;
    getAdminStats(): Promise<{
        totalDevices: any;
        onlineCount: any;
        errorCount: any;
        totalRevenue: any;
        devices: any;
    }>;
    adminToggle(deviceId: string, status: KioskStatus): Promise<Omit<any, "apiSecret" | "wifiPassword">>;
    remove(deviceId: string): Promise<any>;
    update(deviceId: string, body: any): Promise<Omit<any, "apiSecret" | "wifiPassword">>;
    rotateSecret(deviceId: string): Promise<{
        apiSecret: string;
    }>;
    findAll(): Promise<any>;
    findOne(deviceId: string): Promise<Omit<any, "apiSecret" | "wifiPassword">>;
    heartbeat(deviceId: string): Promise<Omit<any, "apiSecret" | "wifiPassword">>;
    updateNetwork(deviceId: string, networkDto: any): Promise<Omit<any, "apiSecret" | "wifiPassword">>;
    updateStatus(deviceId: string, updateDto: UpdateKioskStatusDto): Promise<Omit<any, "apiSecret" | "wifiPassword">>;
}
