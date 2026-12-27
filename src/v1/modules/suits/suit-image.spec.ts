import { parseNeck, transparentPngSize } from './suit-image';

function png(width: number, height: number, colorType: number): Buffer {
  const data = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data);
  data.writeUInt32BE(width, 16);
  data.writeUInt32BE(height, 20);
  data[25] = colorType;
  return data;
}

describe('suit uploads', () => {
  const size = { width: 1000, height: 1000 };

  it('takes only a PNG that can be transparent', () => {
    expect(transparentPngSize(png(800, 900, 6))).toEqual({ width: 800, height: 900 });
    expect(() => transparentPngSize(png(800, 900, 2))).toThrow();
    expect(() => transparentPngSize(Buffer.from('not a png'))).toThrow();
  });

  it('checks the neck points', () => {
    const neck = [[400, 300], [500, 420], [600, 300]];
    expect(parseNeck(JSON.stringify(neck), size)).toEqual(neck);
    expect(() => parseNeck([...neck].reverse(), size)).toThrow();
    expect(() => parseNeck('[[1,2]]', size)).toThrow();
    expect(() => parseNeck([[440, 300], [500, 420], [560, 300]], size)).toThrow('ঝাপসা');
    expect(() => parseNeck([[440, 900], [500, 950], [560, 900]], size)).toThrow();
  });
});
