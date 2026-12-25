import { frameMessage, testHeader } from '../test/frameMessage';
import { LatestFrameDecoder } from './LatestFrameDecoder';

const bitmap = { width: 1280, height: 720, close: vi.fn() };

/** Decodes frames, named by their time, when the test says so. */
function setUp() {
  let succeed: (decoded: unknown) => void = () => undefined;
  let fail: (reason: Error) => void = () => undefined;
  vi.stubGlobal(
    'createImageBitmap',
    () =>
      new Promise((resolve, reject) => {
        succeed = resolve;
        fail = reject;
      }),
  );
  const shown: string[] = [];
  const decoder = new LatestFrameDecoder((_, header) => {
    shown.push(header.captured_at);
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  return {
    decoder,
    shown,
    push: (name: string) => {
      decoder.push(frameMessage(testHeader({ captured_at: name })));
    },
    finishDecoding: async () => {
      succeed(bitmap);
      await settle();
    },
    failDecoding: async () => {
      fail(new Error('Not a JPEG.'));
      await settle();
    },
  };
}

describe('LatestFrameDecoder', () => {
  beforeEach(() => {
    bitmap.close.mockClear();
  });

  it('skips frames that a newer one overtakes while another decodes', async () => {
    const { shown, push, finishDecoding } = setUp();
    push('first');
    push('overtaken');
    push('newest');
    await finishDecoding();
    await finishDecoding();

    expect(shown).toEqual(['first', 'newest']);
  });

  it('goes on after a damaged frame', async () => {
    const { shown, push, failDecoding, finishDecoding } = setUp();
    push('damaged');
    await failDecoding();
    push('next');
    await finishDecoding();

    expect(shown).toEqual(['next']);
  });

  it('frees a frame that was discarded while it was decoding', async () => {
    const { decoder, shown, push, finishDecoding } = setUp();
    push('discarded');
    decoder.discard();
    await finishDecoding();

    expect(shown).toEqual([]);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });
});
