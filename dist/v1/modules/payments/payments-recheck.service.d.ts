import { PaymentsService } from './payments.service';
export declare class PaymentsRecheckService {
    private readonly payments;
    constructor(payments: PaymentsService);
    run(): Promise<number>;
}
