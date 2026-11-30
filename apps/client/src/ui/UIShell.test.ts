import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type UIConfig, UIShell } from './UIShell.ts';

/**
 * UIShell only needs element creation, styles and appends. Keeping the fake this
 * small means the test exercises the real toast/live-region code without adding
 * a DOM dependency just for one regression.
 */
class FakeElement {
  className = '';
  id = '';
  textContent = '';
  readonly attributes = new Map<string, string>();
  readonly children: FakeElement[] = [];
  readonly style = { cssText: '', pointerEvents: '' };
  private parent: FakeElement | null = null;

  appendChild(child: FakeElement): FakeElement {
    child.parent = this;
    this.children.push(child);
    return child;
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  remove(): void {
    if (!this.parent) return;
    const index = this.parent.children.indexOf(this);
    if (index >= 0) this.parent.children.splice(index, 1);
    this.parent = null;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
}

Object.defineProperty(globalThis, 'document', {
  configurable: true,
  value: {
    documentElement: { style: { setProperty: () => undefined } },
    createElement: () => new FakeElement(),
  },
});

const frameQueue: FrameRequestCallback[] = [];
let frameId = 0;
Object.defineProperty(globalThis, 'requestAnimationFrame', {
  configurable: true,
  value: (callback: FrameRequestCallback) => {
    frameQueue.push(callback);
    frameId += 1;
    return frameId;
  },
});

function flushFrames(): void {
  for (const callback of frameQueue.splice(0)) callback(0);
}

function createShell(): { root: FakeElement; shell: UIShell } {
  const root = new FakeElement();
  const config = {
    textScale: 1,
    layers: { toast: 50 },
    toastDurationMs: 0,
    toastMaxStack: 3,
  } as unknown as UIConfig;
  return { root, shell: new UIShell(config, root as unknown as HTMLElement) };
}

function liveRegion(root: FakeElement): FakeElement | undefined {
  return root.children.find((element) => element.id === 'pl-live-status');
}

function toasts(root: FakeElement): FakeElement[] {
  return root.children.filter((element) => element.className.includes('ui-toast'));
}

describe('the mutation receipt live region', () => {
  it('is a persistent polite status region with the receipt text', () => {
    const { root, shell } = createShell();
    const live = liveRegion(root);
    assert.ok(live);
    assert.equal(live.getAttribute('role'), 'status');
    assert.equal(live.getAttribute('aria-live'), 'polite');

    const seen: unknown[] = [];
    shell.onToast((options) => seen.push(options));
    const message = 'Mutation acquired: Thick cortex · steady upkeep 0.14 E/s';
    shell.announceToast({ message, durationMs: 0 });
    flushFrames();

    assert.equal(live.textContent, message);
    assert.equal(toasts(root).at(-1)?.textContent, message);
    assert.deepEqual(seen, [{ message, durationMs: 0 }]);
  });

  it('leaves the live region quiet for a normal toast', () => {
    const { root, shell } = createShell();
    const live = liveRegion(root);
    assert.ok(live);
    const receipt = 'Mutation acquired: Silica cuticle · steady upkeep 0.08 E/s';
    const seen: unknown[] = [];
    shell.onToast((options) => seen.push(options));
    shell.announceToast({ message: receipt, durationMs: 0 });
    flushFrames();

    shell.toast({ message: 'Dev command applied', durationMs: 0 });
    flushFrames();

    assert.equal(live.textContent, receipt);
    assert.equal(toasts(root).at(-1)?.textContent, 'Dev command applied');
    assert.deepEqual(seen, [
      { message: receipt, durationMs: 0 },
      { message: 'Dev command applied', durationMs: 0 },
    ]);
  });

  it('announces nothing while toasts are suppressed', () => {
    const { root, shell } = createShell();
    const live = liveRegion(root);
    assert.ok(live);
    shell.setToastsEnabled(false);
    shell.announceToast({ message: 'Mutation acquired: A', durationMs: 0 });
    flushFrames();

    assert.equal(live.textContent, '');
    assert.equal(toasts(root).length, 0);
  });

  it('announces simultaneous receipts as separate sentences', () => {
    const { root, shell } = createShell();
    const live = liveRegion(root);
    assert.ok(live);
    shell.announceToast({ message: 'Mutation acquired: A', durationMs: 0 });
    shell.announceToast({ message: 'Mutation acquired: B', durationMs: 0 });
    flushFrames();

    assert.equal(live.textContent, 'Mutation acquired: A. Mutation acquired: B');
  });
});
