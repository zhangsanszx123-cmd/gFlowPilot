import { describe, expect, it } from "vitest";
import SwaggerParser from "@apidevtools/swagger-parser";
import { createOpenApi, agentGuide } from "../../src/server/openapi.js";

describe("OpenAPI contract", () => {
  it("validates as OpenAPI 3.1, resolves references and does not include runtime secrets", async () => {
    const doc = createOpenApi("0.1.5", "http://127.0.0.1:12345");
    await SwaggerParser.validate(JSON.parse(JSON.stringify(doc)));
    expect(doc.openapi).toBe("3.1.0");
    expect(doc.servers).toEqual([{ url: "http://127.0.0.1:12345" }]);
    expect(JSON.stringify(doc)).not.toContain("C:\\Users\\");
    const request = doc.components.schemas.GenerationRequest as {
      properties: Record<string, unknown>;
    };
    expect(request.properties).toHaveProperty("duration");
    expect(request.properties).toHaveProperty("maxCredits");
    expect(request.properties).not.toHaveProperty("modelFromConfig");
    expect(doc.paths["/jobs"].post.responses).toHaveProperty("201");
    expect(doc.paths["/jobs"].post.responses).not.toHaveProperty("200");
    expect(doc.security).toEqual([{ bearerAuth: [] }]);
    expect(agentGuide).toContain("no Idempotency-Key support");
  });
});
