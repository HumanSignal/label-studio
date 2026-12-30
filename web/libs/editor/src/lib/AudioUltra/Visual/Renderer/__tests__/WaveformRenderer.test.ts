/**
 * Unit tests for WaveformRenderer (lib/AudioUltra/Visual/Renderer/WaveformRenderer.ts).
 */
import { WaveformRenderer } from "../WaveformRenderer";

const samples = Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i));
const view = { width: 100, zoom: 1, scrollLeftPx: 0, samplesPerPx: 10, dataLength: samples.length };

function setup() {
  let layerUpdated = () => {};
  const layer = {
    isVisible: true,
    width: 100,
    height: 32,
    clear: mock(),
    save: mock(),
    restore: mock(),
    beginPath: mock(),
    moveTo: mock(),
    lineTo: mock(),
    stroke: mock(),
    shift: mock(),
    fillRect: mock(),
    on: mock((_event: string, callback: () => void) => {
      layerUpdated = callback;
    }),
  } as any;
  const backgroundLayer = { ...layer, clear: mock(), stroke: mock() };
  const renderer = new WaveformRenderer({ layer, backgroundLayer, config: { renderId: 0, waveHeight: 32 } });
  // Draw right away instead of once per animation frame
  (renderer as any).rateLimitedRenderer = { scheduleDraw: (context: any, draw: any) => draw(context), reset() {} };
  renderer.init(view, { channelCount: 1, chunks: [[samples]] } as any);

  /** How many times the waveform itself is rendered by the given action */
  const rendersOf = (action: () => void) => {
    const before = layer.stroke.mock.calls.length;
    action();
    return layer.stroke.mock.calls.length - before;
  };
  return { renderer, layer, rendersOf, updateLayer: () => layerUpdated() };
}

describe("WaveformRenderer", () => {
  it("does not render the waveform again when nothing changed", () => {
    const { renderer, rendersOf } = setup();

    expect(rendersOf(() => renderer.draw(view))).toBe(1);
    expect(
      rendersOf(() => {
        for (let frame = 0; frame < 60; frame++) renderer.draw({ ...view });
      }),
    ).toBe(0);
  });

  it.each([
    ["width", { width: 80 }],
    ["zoom", { zoom: 2, samplesPerPx: 5 }],
    ["scroll", { scrollLeftPx: 3 }],
  ])("renders again when %s changed", (_name, change) => {
    const { renderer, rendersOf } = setup();
    renderer.draw(view);

    expect(rendersOf(() => renderer.draw({ ...view, ...change }))).toBe(1);
  });

  it("renders again when the config changed, on resize and when the layer was updated", () => {
    const { renderer, rendersOf, updateLayer } = setup();
    renderer.draw(view);

    renderer.updateConfig({ amp: 2 });
    expect(rendersOf(() => renderer.draw(view))).toBe(1);
    renderer.updateConfig({ waveColor: "red" });
    expect(rendersOf(() => renderer.draw(view))).toBe(1);
    renderer.onResize();
    expect(rendersOf(() => renderer.draw(view))).toBe(1);
    updateLayer();
    expect(rendersOf(() => renderer.draw(view))).toBe(1);
    expect(rendersOf(() => renderer.draw(view))).toBe(0);
  });
});
