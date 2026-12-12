import { describe, expect, it } from "vitest";
import {
  agentToggleIsOn,
  diffSettings,
  pickReplacement,
  sameModel,
} from "../../src/flow/settings-apply.js";

describe("Flow Agent switch compatibility", () => {
  it("reads the legacy aria-pressed state", () => {
    expect(agentToggleIsOn("true", "switch")).toBe(true);
    expect(agentToggleIsOn("false", "switch checked")).toBe(false);
  });

  it("reads the current Material checked class when aria-pressed is absent", () => {
    expect(agentToggleIsOn(null, "mat-mdc-tooltip-trigger switch checked")).toBe(true);
    expect(agentToggleIsOn(null, "mat-mdc-tooltip-trigger switch")).toBe(false);
  });
});

describe("retirement badge compatibility", () => {
  it("accepts old requests that include a retirement badge", () => {
    expect(sameModel("Omni 1.1 Flash Leaving Dec 8", "Omni 1.1 Flash")).toBe(true);
    expect(sameModel("Omni 1.1 Flash Leaving Dec 8", "Omni 1.2 Flash")).toBe(false);
    expect(
      diffSettings(
        { mode: "video", model: "Omni 1.1 Flash Leaving Dec 8", outputs: 1 },
        { mode: "video", model: "Omni 1.1 Flash", outputs: 1 },
      ),
    ).toEqual([]);
  });
});

const IMAGE_MODELS = ["Nano Banana", "Nano Banana 2.1", "Nano Banana Pro", "Imagen"];
const VIDEO_MODELS = ["Veo", "Veo 3.1", "Veo 3.1 Fast"];

describe("pickReplacement", () => {
  it("takes the next version of the same family", () => {
    expect(pickReplacement("Nano Banana 2", IMAGE_MODELS)).toBe("Nano Banana 2.1");
    expect(pickReplacement("Veo 3", VIDEO_MODELS)).toBe("Veo 3.1");
  });

  it("matches the name case-insensitively and ignores spacing", () => {
    expect(pickReplacement("  veo 3 ", VIDEO_MODELS)).toBe("Veo 3.1");
  });

  it("picks the smallest version above the wanted one", () => {
    const offered = ["Nano Banana 2.1", "Nano Banana 2.3", "Nano Banana 3"];
    expect(pickReplacement("Nano Banana 2", offered)).toBe("Nano Banana 2.1");
    expect(pickReplacement("Nano Banana 2.2", offered)).toBe("Nano Banana 2.3");
  });

  it("refuses a different family, even with a higher version", () => {
    expect(pickReplacement("Nano Banana 2", ["Imagen 3", "Imagen 4"])).toBeUndefined();
    expect(pickReplacement("Nano Banana 2", ["Nano Banana", "Nano Banana Pro"])).toBeUndefined();
  });

  it("refuses an older or equal version", () => {
    expect(pickReplacement("Nano Banana 2.1", IMAGE_MODELS)).toBeUndefined();
    expect(pickReplacement("Veo 3.1 Fast", VIDEO_MODELS)).toBeUndefined();
  });

  it("refuses a name without a version, since there is nothing to step up from", () => {
    expect(pickReplacement("Nano Banana", IMAGE_MODELS)).toBeUndefined();
    expect(pickReplacement("Imagen", IMAGE_MODELS)).toBeUndefined();
  });

  it("refuses a version with more than one dot, since it cannot be compared", () => {
    expect(pickReplacement("Nano Banana 2.1.1", ["Nano Banana 2.2"])).toBeUndefined();
    expect(pickReplacement("Nano Banana 2", ["Nano Banana 2.1.1"])).toBeUndefined();
  });

  it("finds nothing when nothing is offered", () => {
    expect(pickReplacement("Nano Banana 2", [])).toBeUndefined();
  });
});
