import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import Stripe from 'stripe';
import { PrintGateway } from '../print-gateway/print.gateway';

@Injectable()
export class PaymentsService {
  private stripe: any;
  private readonly appUrl = process.env.APP_URL || 'http://localhost:5000';
  private readonly frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';

  constructor(
    private readonly prisma: PrismaService,
    private readonly printGateway: PrintGateway,
  ) {
    if (process.env.STRIPE_SECRET_KEY) {
      this.stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
        apiVersion: '2025-01-27' as any,
      });
    }
  }

  async initPayment(orderId: string, method?: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (order.paymentStatus === 'COMPLETED') {
      throw new BadRequestException('Order is already paid');
    }

    const selectedMethod = (method || 'STRIPE').toUpperCase();

    // If Stripe key is missing or not card payment, allow simulation / gateway redirect fallback
    if (!process.env.STRIPE_SECRET_KEY || selectedMethod !== 'STRIPE') {
      // Record payment attempt in DB
      await this.prisma.payment.create({
        data: {
          orderId: order.id,
          amount: order.totalAmount || 0,
          method: (selectedMethod in ['CASH', 'BKASH', 'NAGAD', 'SSLCOMMERZ', 'STRIPE'] ? selectedMethod : 'STRIPE') as any,
          transactionId: `TXN-${Date.now()}-${order.id.slice(0, 8)}`,
        },
      });

      return {
        message: 'Payment initiated successfully',
        paymentUrl: null,
        url: null,
        success: true,
      };
    }

    // Stripe checkout session তৈরি করা
    try {
      const session = await this.stripe.checkout.sessions.create({
        payment_method_types: ['card'],
        line_items: [
          {
            price_data: {
              currency: 'bdt',
              product_data: {
                name: `Printing Service - Order #${order.id.slice(0, 8)}`,
                description: `File: ${order.fileName}, Pages: ${order.pageCount}`,
              },
              unit_amount: Math.round((order.totalAmount || 0) * 100), // Stripe expects amount in cents
            },
            quantity: 1,
          },
        ],
        mode: 'payment',
        success_url: `${this.appUrl}/v1/payments/success?session_id={CHECKOUT_SESSION_ID}&orderId=${orderId}`,
        cancel_url: `${this.frontendUrl}/checkout?orderId=${orderId}&status=cancelled`,
        metadata: {
          orderId: orderId,
        },
      });

      // পেমেন্ট রেকর্ড তৈরি করা
      await this.prisma.payment.create({
        data: {
          orderId: order.id,
          amount: order.totalAmount || 0,
          method: 'STRIPE',
          transactionId: session.id,
        },
      });

      return {
        url: session.url,
        paymentUrl: session.url,
        message: 'Payment session created',
        success: true,
      };
    } catch (error) {
      throw new BadRequestException(`Stripe Error: ${error.message}`);
    }
  }

  async paymentSuccess(payload: any) {
    const { session_id, orderId } = payload;

    try {
      // ১. সেশন ভেরিফাই করা
      const session = await this.stripe.checkout.sessions.retrieve(session_id);

      // Validate session matches order (prevent session reuse)
      if (session.metadata?.orderId !== orderId) {
        throw new BadRequestException('Session does not match order');
      }

      // Idempotency check
      const existingOrder = await this.prisma.order.findUnique({ where: { id: orderId } });
      if (!existingOrder) throw new NotFoundException('Order not found');
      if (existingOrder.paymentStatus === 'COMPLETED') {
        return { message: 'Already processed', orderId };
      }

      if (session.payment_status === 'paid') {
        // ২. অর্ডার এবং পেমেন্ট স্ট্যাটাস আপডেট করা
        const updatedOrder = await this.prisma.$transaction(async (prisma) => {
          return await prisma.order.update({
            where: { id: orderId },
            data: {
              paymentStatus: 'COMPLETED',
              printStatus: 'QUEUED',
              paidAmount: (session.amount_total || 0) / 100, // cents to BDT
            },
          });
        });

        // ৩. কিওস্ক এবং এর printers তথ্য খুঁজে বের করা
        const kiosk: any = await this.prisma.kiosk.findUnique({
          where: { deviceId: updatedOrder.kioskId },
          include: {
            printers: {
              where: { isActive: true },
            },
          },
        });

        let selectedPrinter: any = null;
        if (kiosk?.printers && kiosk.printers.length > 0) {
          if (updatedOrder.isColor) {
            selectedPrinter =
              kiosk.printers.find((p: any) => p.supportsColor) ||
              kiosk.printers[0];
          } else {
            selectedPrinter =
              kiosk.printers.find((p: any) => p.supportsBW) ||
              kiosk.printers[0];
          }
        }

        // ৪. Kiosk software এ socket-এর মাধ্যমে print job পাঠানো
        const jobSent = this.printGateway.sendPrintJob(updatedOrder.kioskId, {
          orderId: updatedOrder.id,
          orderNumber: updatedOrder.orderNumber,
          fileUrl: updatedOrder.fileUrl,
          fileName: updatedOrder.fileName,
          pageCount: updatedOrder.pageCount,
          copyCount: updatedOrder.copyCount,
          isColor: updatedOrder.isColor,
          isDuplex: updatedOrder.isDuplex,
          orientation: updatedOrder.orientation,
          paperSize: (updatedOrder as any).paperSize || 'A4',
          fitMode: (updatedOrder as any).fitMode || 'fit',
          targetPrinter: selectedPrinter?.windowsName || null,
          totalAmount: updatedOrder.totalAmount,
        });

        if (!jobSent) {
          console.warn(
            `Kiosk ${updatedOrder.kioskId} is OFFLINE. Order ${orderId} queued in DB.`,
          );
        }

        return { message: 'Payment successful', orderId };
      }

      throw new BadRequestException('Payment not completed');
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof NotFoundException) throw error;
      throw new BadRequestException(`Stripe Verification Error: ${error.message}`);
    }
  }

  // Cash payment intent — record payment, mark order COMPLETED, and dispatch to kiosk
  async recordCashIntent(orderId: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');
    if (order.paymentStatus === 'COMPLETED') {
      return { message: 'Order already paid', orderId };
    }

    // Record cash payment
    await this.prisma.payment.create({
      data: {
        orderId: order.id,
        amount: order.totalAmount || 0,
        method: 'CASH',
        transactionId: `CASH-INTENT-${Date.now()}-${order.id.slice(0, 8)}`,
      },
    });

    // Mark order as COMPLETED and QUEUED
    const updatedOrder = await this.prisma.order.update({
      where: { id: orderId },
      data: {
        paymentStatus: 'COMPLETED',
        printStatus: 'QUEUED',
        paidAmount: order.totalAmount || 0,
      },
    });

    // Dispatch print job to kiosk
    const kiosk: any = await this.prisma.kiosk.findUnique({
      where: { deviceId: updatedOrder.kioskId },
      include: {
        printers: {
          where: { isActive: true },
        },
      },
    });

    let selectedPrinter: any = null;
    if (kiosk?.printers && kiosk.printers.length > 0) {
      if (updatedOrder.isColor) {
        selectedPrinter =
          kiosk.printers.find((p: any) => p.supportsColor) ||
          kiosk.printers[0];
      } else {
        selectedPrinter =
          kiosk.printers.find((p: any) => p.supportsBW) ||
          kiosk.printers[0];
      }
    }

    this.printGateway.sendPrintJob(updatedOrder.kioskId, {
      orderId: updatedOrder.id,
      orderNumber: updatedOrder.orderNumber,
      fileUrl: updatedOrder.fileUrl,
      fileName: updatedOrder.fileName,
      pageCount: updatedOrder.pageCount,
      copyCount: updatedOrder.copyCount,
      isColor: updatedOrder.isColor,
      isDuplex: updatedOrder.isDuplex,
      orientation: updatedOrder.orientation,
      paperSize: (updatedOrder as any).paperSize || 'A4',
      fitMode: (updatedOrder as any).fitMode || 'fit',
      targetPrinter: selectedPrinter?.windowsName || null,
      totalAmount: updatedOrder.totalAmount,
    });

    return {
      message: 'Cash payment recorded and print job queued.',
      orderId,
      success: true,
    };
  }

  // Stripe Webhook handler with signature verification
  async handleWebhook(rawBody: Buffer, signature: string) {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!webhookSecret) throw new Error('STRIPE_WEBHOOK_SECRET not configured');

    let event: any;
    try {
      event = this.stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
    } catch (err: any) {
      throw new BadRequestException(`Webhook signature verification failed: ${err.message}`);
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as any;
      const orderId = session.metadata?.orderId;
      if (!orderId) return { received: true };

      // Idempotency check
      const order = await this.prisma.order.findUnique({ where: { id: orderId } });
      if (!order || order.paymentStatus === 'COMPLETED') return { received: true };

      await this.prisma.$transaction(async (prisma) => {
        await prisma.order.update({
          where: { id: orderId },
          data: {
            paymentStatus: 'COMPLETED',
            printStatus: 'QUEUED',
            paidAmount: (session.amount_total || 0) / 100,
          },
        });
      });

      // Dispatch print job
      const kiosk: any = await this.prisma.kiosk.findUnique({
        where: { deviceId: order.kioskId },
        include: { printers: { where: { isActive: true } } },
      });

      let selectedPrinter: any = null;
      if (kiosk?.printers?.length > 0) {
        selectedPrinter = order.isColor
          ? kiosk.printers.find((p: any) => p.supportsColor) || kiosk.printers[0]
          : kiosk.printers.find((p: any) => p.supportsBW) || kiosk.printers[0];
      }

      this.printGateway.sendPrintJob(order.kioskId, {
        orderId: order.id,
        orderNumber: order.orderNumber,
        fileUrl: order.fileUrl,
        fileName: order.fileName,
        pageCount: order.pageCount,
        copyCount: order.copyCount,
        isColor: order.isColor,
        isDuplex: order.isDuplex,
        orientation: order.orientation,
        targetPrinter: selectedPrinter?.windowsName || null,
        totalAmount: order.totalAmount,
      });
    }

    return { received: true };
  }

  // To fetch all payments (admin use)
  async findAll(page = 1, limit = 50) {
    const pageNum = Math.max(1, page);
    const limitNum = Math.min(100, Math.max(1, limit));
    const skip = (pageNum - 1) * limitNum;
    return this.prisma.payment.findMany({
      skip,
      take: limitNum,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id } });
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }
}
