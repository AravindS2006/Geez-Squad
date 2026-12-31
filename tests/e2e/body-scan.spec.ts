import { expect, test, type Page } from '@playwright/test';
import { allCoachLines, coachClipName, REPORT_LINE } from '../../src/lib/scan-coach';

// The camera is a real MediaStream from a canvas; the pose worker is a deterministic fixture
// that returns a standing person (front or side, switchable from the test). This proves the
// guided flow, the report and the camera/worker lifecycle, not pose accuracy on real bodies.
type ScanFixture = {
  scanView: 'front' | 'side' | 'none';
  cameraStopped: boolean;
  workersTerminated: number;
  framesAnalysed: number;
  spoken: string[];
  played: string[];
};

async function addScanFixture(page: Page) {
  await page.addInitScript(() => {
    const fixture = window as unknown as ScanFixture;
    fixture.scanView = 'front';
    fixture.cameraStopped = false;
    fixture.workersTerminated = 0;
    fixture.framesAnalysed = 0;
    fixture.spoken = [];
    fixture.played = [];
    // Voice stubs: record what the coach says and finish each line at once. Recorded clips are
    // played through Web Audio (recorded by file name); speech is only the fallback.
    const clipOf = new WeakMap<object, string>();
    const realFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await realFetch(input, init);
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (!url.includes('/coach-voice/')) return response;
      const data = await response.arrayBuffer();
      clipOf.set(data, url.split('/').pop()!);
      return { ok: response.ok, arrayBuffer: async () => data } as Response;
    };
    const decode = BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData = async function (data: ArrayBuffer) {
      const name = clipOf.get(data);
      const buffer = await decode.call(this, data);
      if (name) clipOf.set(buffer, name);
      return buffer;
    };
    AudioBufferSourceNode.prototype.start = function () {
      const name = this.buffer ? clipOf.get(this.buffer) : undefined;
      if (name) fixture.played.push(name);
      setTimeout(() => this.onended?.(new Event('ended')), 10);
    };
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        speaking: false,
        pending: false,
        getVoices: () => [],
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        cancel: () => undefined,
        resume: () => undefined,
        speak: (u: SpeechSynthesisUtterance) => {
          if (u.text) fixture.spoken.push(u.text);
          setTimeout(() => u.onstart?.(new Event('start') as SpeechSynthesisEvent), 5);
          setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 10);
        },
      },
    });
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    const paint = () => {
      const context = canvas.getContext('2d')!;
      context.fillStyle = `hsl(${(performance.now() / 20) % 360} 30% 30%)`;
      context.fillRect(0, 0, 640, 480);
      requestAnimationFrame(paint);
    };
    paint();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => {
          const stream = canvas.captureStream(30);
          for (const track of stream.getTracks()) {
            const stop = track.stop.bind(track);
            track.stop = () => {
              fixture.cameraStopped = true;
              stop();
            };
          }
          return stream;
        },
      },
    });
    const v = (x: number, y: number, vis = 0.99) => ({
      x,
      y,
      z: 0,
      visibility: vis,
      presence: vis,
    });
    const pose = () => {
      const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
      const set = (i: number, x: number, y: number, vis?: number) => (p[i] = v(x, y, vis));
      if (fixture.scanView === 'front') {
        set(0, 0.5, 0.12);
        set(7, 0.53, 0.12);
        set(8, 0.47, 0.12);
        set(11, 0.6, 0.25);
        set(12, 0.4, 0.25);
        set(13, 0.62, 0.38);
        set(14, 0.38, 0.38);
        set(15, 0.63, 0.5);
        set(16, 0.37, 0.5);
        set(23, 0.56, 0.55);
        set(24, 0.44, 0.55);
        set(25, 0.56, 0.72);
        set(26, 0.44, 0.72);
        set(27, 0.56, 0.9);
        set(28, 0.44, 0.9);
      } else if (fixture.scanView === 'side') {
        // Like the real model in profile: the far side is hidden, so its visibility is low.
        set(0, 0.53, 0.12);
        set(7, 0.5, 0.12);
        set(11, 0.5, 0.25);
        set(12, 0.51, 0.25, 0.2);
        set(15, 0.5, 0.5);
        set(23, 0.5, 0.55);
        set(24, 0.505, 0.55, 0.2);
        set(25, 0.5, 0.72);
        set(26, 0.505, 0.72, 0.2);
        set(27, 0.5, 0.9);
        set(28, 0.505, 0.9, 0.2);
        set(29, 0.48, 0.92);
        set(31, 0.54, 0.93);
      }
      return fixture.scanView === 'none' ? [] : [p];
    };
    class ScanWorker {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      onerror = null;
      postMessage(data: { type: string; bitmap?: ImageBitmap; width?: number; height?: number }) {
        if (data.type === 'init')
          setTimeout(
            () => this.onmessage?.({ data: { type: 'ready', variant: 'full', delegate: 'CPU' } }),
            20,
          );
        if (data.type === 'frame')
          setTimeout(() => {
            fixture.framesAnalysed += 1;
            this.onmessage?.({
              data: {
                type: 'result',
                poses: pose(),
                width: data.width,
                height: data.height,
                bitmap: data.bitmap,
              },
            });
          }, 30);
      }
      terminate() {
        fixture.workersTerminated += 1;
      }
    }
    (window as unknown as { Worker: unknown }).Worker = ScanWorker;
  });
}

test('the landing page leads to the body scan', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: /free fitness check/i })).toHaveAttribute(
    'href',
    '/scan',
  );
  await page
    .getByRole('navigation', { name: 'Direct shortcuts' })
    .getByRole('link', { name: 'Fitness Lab' })
    .click();
  const section = page.locator('#scan');
  await expect(section.getByRole('heading', { name: /checked in 4 minutes/i })).toBeVisible();
  await expect(section.getByRole('link', { name: /start my fitness check/i })).toHaveAttribute(
    'href',
    '/scan',
  );
});

test('guided scan: position, countdown, capture, report, camera released', async ({ page }) => {
  await addScanFixture(page);
  await page.goto('/scan');
  await expect(page.getByRole('heading', { name: /know your body/i })).toBeVisible();
  await page.getByRole('button', { name: /start the check/i }).click();

  const scanner = page.getByRole('region', { name: 'Fitness check camera' });
  await expect(scanner.getByRole('heading', { name: 'Posture · front' })).toBeVisible();
  // Framed, then 3-2-1, then a 4 second capture that ends on its own.
  await expect(scanner.getByText('Posture · front done')).toBeVisible({ timeout: 15000 });
  await expect(scanner.getByText(/Shoulder level/)).toBeVisible();

  // The next test needs a side view: a front pose is held back with a hint.
  await expect(scanner.getByRole('heading', { name: 'Posture · side' })).toBeVisible({
    timeout: 5000,
  });
  await expect(scanner.getByRole('status').first()).toHaveText(/turn sideways/i);
  await page.evaluate(() => ((window as unknown as ScanFixture).scanView = 'side'));
  await expect(scanner.getByText('Posture · side done')).toBeVisible({ timeout: 15000 });

  // Losing the person during framing keeps the test waiting rather than inventing data.
  await expect(scanner.getByRole('heading', { name: 'Overhead reach' })).toBeVisible({
    timeout: 5000,
  });
  await page.evaluate(() => ((window as unknown as ScanFixture).scanView = 'none'));
  await expect(scanner.getByRole('status').first()).toHaveText(/step into the frame/i);

  await scanner.getByRole('button', { name: /see my report/i }).click();
  const report = page.getByRole('article');
  await expect(report.getByRole('heading', { level: 1 })).toContainText(/report/i);
  await expect(report.getByRole('region', { name: 'Scores by area' })).toContainText('Posture');
  await expect(report.getByRole('row', { name: /Shoulder level/ })).toBeVisible();
  await expect(report.getByText(/Skipped: .*Overhead reach/)).toBeVisible();
  await expect(report.getByRole('link', { name: /send my results/i })).toHaveAttribute(
    'href',
    /wa\.me/,
  );

  const state = await page.evaluate(() => {
    const { framesAnalysed, cameraStopped, workersTerminated, spoken, played } =
      window as unknown as ScanFixture;
    return { framesAnalysed, cameraStopped, workersTerminated, spoken, played };
  });
  // Every line came from a recorded clip (no reliance on the phone's own speech engine).
  expect(state.spoken).toEqual([]);
  const byClip = new Map(allCoachLines().map((line) => [coachClipName(line), line]));
  const said = state.played.map((name) => byClip.get(name) ?? name);
  // Everything needed from across the room was also said out loud, in a coach's words.
  expect(said).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/^Let's begin\. Test one of eight\./),
      'Three',
      'Two',
      'One',
      'Hold still and breathe normally.',
      expect.stringMatching(/^(Well done|Very good|Good work)\.$/),
      expect.stringMatching(/^Test two of eight\. Now turn sideways/),
      'Hold still, eyes straight ahead.',
      REPORT_LINE,
    ]),
  );
  // No nagging: the step introduction plus at most three sideways corrections.
  expect(said.filter((line) => /sideways|Side-on/i.test(line)).length).toBeLessThanOrEqual(4);
  // And the on-screen hint text is never just read back verbatim.
  expect(said).not.toContain('Turn sideways, one shoulder to the camera');

  expect(state.framesAnalysed).toBeGreaterThan(20);
  expect(state.cameraStopped).toBe(true);
  expect(state.workersTerminated).toBeGreaterThan(0);

  // The result is remembered on this device for the next scan.
  await report.getByRole('button', { name: /check again/i }).click();
  await expect(scanner).toBeVisible();
  await scanner.getByRole('button', { name: 'Stop the scan' }).click();
  await expect(page.getByText(/Your last check on this device/)).toBeVisible();
});
