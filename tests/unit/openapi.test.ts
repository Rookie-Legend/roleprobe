import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OpenApiError, parseOpenApi } from "@/lib/openapi/parse";
import { pathParameters, suggestResourceType } from "@/lib/openapi/path";

const spec = (extra: object) => JSON.stringify({ openapi: "3.1.0", ...extra });

describe("parseOpenApi", () => {
  it("reads every endpoint in the demo API's YAML file", () => {
    const { endpoints } = parseOpenApi(readFileSync("demo-api/openapi.yaml", "utf8"));
    expect(endpoints).toHaveLength(12);
    expect(endpoints).toContainEqual({
      method: "GET",
      path: "/payslips/{payslipId}",
      summary: "One payslip (its owner or an admin)",
      requiresLogin: true,
    });
    expect(endpoints.find(({ path }) => path === "/holidays")?.requiresLogin).toBe(false);
  });

  it("reads JSON, and ignores untestable methods and extensions", () => {
    const { endpoints } = parseOpenApi(
      spec({ paths: { "/a": { get: {}, delete: {}, options: {}, parameters: [] }, "x-note": {} } }),
    );
    expect(endpoints.map(({ method, path }) => `${method} ${path}`)).toEqual(["GET /a", "DELETE /a"]);
  });

  it("works out login rules from the file default and the operation", () => {
    const login = [{ bearer: [] }];
    const hint = (security: object[] | undefined, operation: object) =>
      parseOpenApi(spec({ security, paths: { "/a": { get: operation } } })).endpoints[0]?.requiresLogin;

    expect(hint(login, {})).toBe(true);
    expect(hint(login, { security: [] })).toBe(false);
    expect(hint(undefined, { security: login })).toBe(true);
    expect(hint(login, { security: [{}, ...login] })).toBe(false); // login is optional
    expect(hint(undefined, {})).toBeNull(); // says nothing, so we don't guess
  });

  it.each([
    ["broken syntax", "{ nope: ["],
    ["an empty file", ""],
    ["Swagger 2", JSON.stringify({ swagger: "2.0", paths: {} })],
    ["no paths", spec({})],
    ["no endpoints", spec({ paths: {} })],
    ["a path without a slash", spec({ paths: { a: { get: {} } } })],
    ["a path that uses $ref", spec({ paths: { "/a": { $ref: "other.yaml" } } })],
    ["a circular alias", "openapi: 3.0.0\npaths: &p\n  /a: *p"],
    ["a null character", spec({ paths: { "/a": { get: { summary: "\0" } } } })],
  ])("refuses %s with a readable error", (_name, text) => {
    expect(() => parseOpenApi(text)).toThrow(OpenApiError);
  });

  it("refuses a YAML alias bomb quickly", () => {
    const levels = Array.from({ length: 12 }, (_, i) => `l${i + 1}: &l${i + 1} [${Array(10).fill(`*l${i}`).join(",")}]`);
    const bomb = ["openapi: 3.0.0", "l0: &l0 x", ...levels, "paths: {}"].join("\n");
    const start = performance.now();
    expect(() => parseOpenApi(bomb)).toThrow(OpenApiError);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe("path helpers", () => {
  it("lists path parameters", () => {
    expect(pathParameters("/a/{x}/b/{y}")).toEqual(["x", "y"]);
    expect(pathParameters("/a")).toEqual([]);
  });

  it.each([
    ["/payslips/{payslipId}", "payslip"],
    ["/teams/{team_id}/members/{member_id}", "member"],
    ["/payslips/{id}", "payslips"],
    ["/users/{username}", "username"],
    ["/me", null],
  ])("suggests a record type for %s", (path, expected) => {
    expect(suggestResourceType(path)).toBe(expected);
  });
});
