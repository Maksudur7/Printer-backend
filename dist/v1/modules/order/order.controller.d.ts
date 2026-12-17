import { OrderService } from './order.service';
import type { Response } from 'express';
import { UpdateOrderDto } from './dto/update-order.dto';
export declare class OrderController {
    private readonly orderService;
    private readonly logger;
    constructor(orderService: OrderService);
    downloadFile(filename: string, res: Response): Promise<void | Response<any, Record<string, any>>>;
    create(file: Express.Multer.File, body: any): Promise<Order>;
    getPending(kioskId: string): Promise<Order[]>;
    findAll(page?: string, limit?: string): Promise<Order[]>;
    findOne(id: string): Promise<Order>;
    update(id: string, updateOrderDto: UpdateOrderDto): Promise<Order>;
    remove(id: string): Promise<Order>;
}
