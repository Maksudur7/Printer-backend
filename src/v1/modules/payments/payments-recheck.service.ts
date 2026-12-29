import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PaymentsService } from './payments.service';

/** Every three minutes: did an unfinished online payment go through? */
@Injectable()
export class PaymentsRecheckService {
  constructor(private readonly payments: PaymentsService) {}

  @Cron('*/3 * * * *')
  run() {
    return this.payments.recheckOpenPayments();
  }
}
