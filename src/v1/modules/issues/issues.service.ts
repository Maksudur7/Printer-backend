import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';

export const ISSUE_REASONS = [
  'NOT_PRINTED', 'BAD_QUALITY', 'WRONG_PRINT', 'WRONG_COUNT', 'PAYMENT', 'OTHER',
] as const;
export const ISSUE_RESOLUTIONS = ['REPRINTED', 'REFUNDED', 'EXPLAINED'] as const;

/**
 * "Something is wrong with my print": sent by the customer from the
 * tracking page, answered by the shop. It never moves money or prints by
 * itself; the shop reprints or refunds and then says which it did.
 */
@Injectable()
export class IssuesService {
  constructor(private readonly prisma: PrismaService) {}

  private customerView(issue: any) {
    return issue && {
      reason: issue.reason, note: issue.note, status: issue.status,
      resolution: issue.resolution, createdAt: issue.createdAt, resolvedAt: issue.resolvedAt,
    };
  }

  async forOrder(orderId: string) {
    return { issue: this.customerView(
      await this.prisma.orderIssue.findUnique({ where: { orderId } })) };
  }

  async report(orderId: string, body: { reason?: unknown; note?: unknown }) {
    const reason = String(body?.reason ?? '');
    if (!(ISSUE_REASONS as readonly string[]).includes(reason)) {
      throw new BadRequestException('কী সমস্যা হয়েছে, একটি বেছে নিন');
    }
    const note = String(body?.note ?? '').trim().slice(0, 500) || null;
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('অর্ডারটি পাওয়া যায়নি');
    if (!['COMPLETED', 'REFUNDED'].includes(order.paymentStatus) && reason !== 'PAYMENT') {
      throw new BadRequestException('পেমেন্ট হওয়ার পর সমস্যা জানানো যাবে');
    }
    // One per order: writing again updates it and opens it once more.
    const fresh = { reason, note, status: 'OPEN',
      resolution: null, resolvedBy: null, resolvedAt: null };
    const issue = await this.prisma.orderIssue.upsert({
      where: { orderId },
      create: { orderId, kioskId: order.kioskId, ...fresh },
      update: { ...fresh, createdAt: new Date() },
    });
    return { issue: this.customerView(issue) };
  }

  /** Staff list. A shop PC sees its own shop only. */
  async list(req: any, status?: string) {
    const rows = await this.prisma.orderIssue.findMany({
      where: {
        ...(req.kiosk ? { kioskId: req.kiosk.deviceId } : {}),
        ...(status === 'OPEN' || status === 'RESOLVED' ? { status } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        order: {
          select: {
            orderNumber: true, serviceType: true, fileName: true, totalAmount: true,
            paymentStatus: true, printStatus: true, userPhone: true,
            customer: { select: { name: true, phone: true } },
            kiosk: { select: { name: true } },
          },
        },
      },
    });
    return rows.map(({ order, ...issue }) => {
      const phone = order.customer?.phone ?? order.userPhone ?? null;
      return {
      ...issue,
      orderNumber: order.orderNumber,
      serviceType: order.serviceType,
      fileName: order.fileName,
      totalAmount: order.totalAmount,
      paymentStatus: order.paymentStatus,
      printStatus: order.printStatus,
      shopName: order.kiosk?.name ?? null,
      customerName: order.customer?.name ?? null,
      // Like the cash list: a shop PC sees the last four digits only.
      phoneLast4: phone?.slice(-4) ?? null,
      ...(req.kiosk ? {} : { phone }),
      };
    });
  }

  async resolve(req: any, id: string, resolutionRaw: unknown) {
    const resolution = String(resolutionRaw ?? '');
    if (!(ISSUE_RESOLUTIONS as readonly string[]).includes(resolution)) {
      throw new BadRequestException('কীভাবে সমাধান হলো, একটি বেছে নিন');
    }
    const issue = await this.prisma.orderIssue.findUnique({ where: { id } });
    if (!issue) throw new NotFoundException('অভিযোগটি পাওয়া যায়নি');
    if (req.kiosk && issue.kioskId !== req.kiosk.deviceId) {
      throw new ForbiddenException('এটি অন্য দোকানের');
    }
    return this.prisma.orderIssue.update({
      where: { id },
      data: {
        status: 'RESOLVED', resolution, resolvedAt: new Date(),
        resolvedBy: req.kiosk ? `shop:${req.kiosk.deviceId}` : req.user?.email ?? null,
      },
    });
  }
}
