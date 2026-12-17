import { PrintStatus, PaymentStatus } from '@prisma/client';
export declare class UpdateOrderDto {
    printStatus?: PrintStatus;
    paymentStatus?: PaymentStatus;
    pageCount?: number;
    copyCount?: number;
    isColor?: boolean;
}
