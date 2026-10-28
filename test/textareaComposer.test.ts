import { describe, expect, test } from "bun:test";
import { effectScope, ref } from "vue";
import { isTextSubmitKey, useAutoGrowTextarea } from "../src";

const keyboardEvent = (input: Partial<KeyboardEvent>) =>
  ({
    isComposing: false,
    key: "",
    shiftKey: false,
    ...input,
  }) as KeyboardEvent;

describe("textarea composer helpers", () => {
  test("bounds height and enables internal scrolling at the responsive cap", () => {
    const field = {
      scrollHeight: 180,
      style: { height: "", overflowY: "" },
    } as unknown as HTMLTextAreaElement;
    const maxHeight = ref(144);
    const scope = effectScope();
    const composer = scope.run(() =>
      useAutoGrowTextarea(ref(field), { maxHeight }),
    )!;

    composer.resize();
    expect(field.style.height).toBe("144px");
    expect(field.style.overflowY).toBe("auto");

    field.scrollHeight = 80;
    composer.resize();
    expect(field.style.height).toBe("80px");
    expect(field.style.overflowY).toBe("hidden");
    scope.stop();
  });

  test("submits only a plain Enter outside IME composition", () => {
    expect(isTextSubmitKey(keyboardEvent({ key: "Enter" }))).toBe(true);
    expect(
      isTextSubmitKey(keyboardEvent({ isComposing: true, key: "Enter" })),
    ).toBe(false);
    expect(
      isTextSubmitKey(keyboardEvent({ key: "Enter", shiftKey: true })),
    ).toBe(false);
  });
});

test("browser resize requests share one layout read and cancel on disposal", async () => {
  const originalRequest = Object.getOwnPropertyDescriptor(
    globalThis,
    "requestAnimationFrame",
  );
  const originalCancel = Object.getOwnPropertyDescriptor(
    globalThis,
    "cancelAnimationFrame",
  );
  const callbacks = new Map<number, FrameRequestCallback>();
  let nextId = 0;
  let reads = 0;
  let contentHeight = 180;
  Object.defineProperty(globalThis, "requestAnimationFrame", {
    configurable: true,
    value: (callback: FrameRequestCallback) => {
      callbacks.set(++nextId, callback);
      return nextId;
    },
  });
  Object.defineProperty(globalThis, "cancelAnimationFrame", {
    configurable: true,
    value: (id: number) => {
      callbacks.delete(id);
    },
  });
  const scope = effectScope();
  try {
    const field = {
      get scrollHeight() {
        reads++;
        return contentHeight;
      },
      style: { height: "", overflowY: "" },
    } as unknown as HTMLTextAreaElement;
    const composer = scope.run(() =>
      useAutoGrowTextarea(ref(field), { maxHeight: 144 }),
    )!;
    composer.resize();
    composer.resize();
    await Promise.resolve();
    await Promise.resolve();
    expect(callbacks.size).toBe(1);
    expect(reads).toBe(0);
    const paint = () => {
      const pending = [...callbacks.values()];
      callbacks.clear();
      for (const callback of pending) callback(0);
    };
    paint();
    expect(reads).toBe(1);
    expect(field.style.height).toBe("144px");
    expect(field.style.overflowY).toBe("auto");
    contentHeight = 80;
    composer.resize();
    composer.resize();
    paint();
    expect(reads).toBe(2);
    expect(field.style.height).toBe("80px");
    expect(field.style.overflowY).toBe("hidden");
    composer.resize();
    scope.stop();
    expect(callbacks.size).toBe(0);
    composer.resize();
    expect(callbacks.size).toBe(0);
    expect(reads).toBe(2);
  } finally {
    scope.stop();
    if (originalRequest)
      Object.defineProperty(
        globalThis,
        "requestAnimationFrame",
        originalRequest,
      );
    else Reflect.deleteProperty(globalThis, "requestAnimationFrame");
    if (originalCancel)
      Object.defineProperty(globalThis, "cancelAnimationFrame", originalCancel);
    else Reflect.deleteProperty(globalThis, "cancelAnimationFrame");
  }
});
