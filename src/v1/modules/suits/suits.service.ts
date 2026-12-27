import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { StorageService } from '../../shared/storage/storage.service';
import { parseNeck, transparentPngSize } from './suit-image';

@Injectable()
export class SuitsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  list(includeInactive = false) {
    return this.prisma.suitAsset.findMany({
      where: includeInactive ? {} : { active: true },
      select: { id: true, name: true, active: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  private async find(id: string) {
    const suit = await this.prisma.suitAsset.findUnique({ where: { id } });
    if (!suit) throw new NotFoundException('পোশাকটি পাওয়া যায়নি');
    return suit;
  }

  async image(id: string) {
    const suit = await this.find(id);
    return {
      data: await this.storage.readFile(suit.imagePath),
      neck: (suit.neck as number[][]).map((p) => p.join(',')).join(' '),
    };
  }

  async create(file: { buffer?: Buffer } | undefined, body: { name?: unknown; neck?: unknown }) {
    if (!file?.buffer) throw new BadRequestException('পোশাকের ছবি দিন');
    const name = String(body.name ?? '').trim().slice(0, 60);
    if (name.length < 2) throw new BadRequestException('পোশাকের নাম দিন');
    const neck = parseNeck(body.neck, transparentPngSize(file.buffer));
    const id = randomUUID();
    const imagePath = await this.storage.saveFile(`suits/${id}.png`, file.buffer, 'image/png');
    return this.prisma.suitAsset.create({
      data: { id, name, imagePath, neck },
      select: { id: true, name: true, active: true },
    });
  }

  async setActive(id: string, active: boolean) {
    await this.find(id);
    return this.prisma.suitAsset.update({
      where: { id },
      data: { active },
      select: { id: true, name: true, active: true },
    });
  }

  async remove(id: string) {
    await this.find(id);
    await this.prisma.suitAsset.delete({ where: { id } });
    return { success: true };
  }
}
