import { describe, expect, it } from "vitest";
import { canPreviewInline, contentDisposition, isAllowedType, parseStoragePath, safeFileName, storagePathFor } from "@/server/docs/file-rules";

const projectId = "6650f0f0f0f0f0f0f0f0f0f0";

describe("file rules", () => {
  it("allows office/pdf/images and refuses scripts and unknown types", () => {
    expect(isAllowedType("application/pdf")).toBe(true);
    expect(isAllowedType("Application/PDF; charset=binary")).toBe(true);
    expect(isAllowedType("text/html")).toBe(false);
    expect(isAllowedType("image/svg+xml")).toBe(false);
    expect(isAllowedType("application/x-msdownload")).toBe(false);
    expect(isAllowedType("")).toBe(false);
  });

  it("only previews safe types inline", () => {
    expect(canPreviewInline("application/pdf")).toBe(true);
    expect(canPreviewInline("application/zip")).toBe(false);
  });

  it("cleans file names, never empty, no path parts", () => {
    expect(safeFileName("../../etc/passwd")).toBe("passwd");
    expect(safeFileName("Budget FY27 (final).xlsx")).toBe("Budget_FY27_final_.xlsx");
    expect(safeFileName("...")).toBe("file");
    expect(safeFileName("C:\\Users\\me\\report.pdf")).toBe("report.pdf");
  });

  it("builds and checks project-scoped storage paths", () => {
    const pathname = storagePathFor(projectId, "8f1d2c3b-1111-2222-3333-444455556666", "My Report.pdf");
    expect(pathname).toBe(`projects/${projectId}/docs/8f1d2c3b-1111-2222-3333-444455556666/My_Report.pdf`);
    expect(parseStoragePath(pathname)).toMatchObject({ projectId, fileName: "My_Report.pdf" });
    expect(parseStoragePath(`projects/${projectId}/docs/../../x`)).toBeNull();
    expect(parseStoragePath("elsewhere/file.pdf")).toBeNull();
  });

  it("writes a safe Content-Disposition for any name", () => {
    expect(contentDisposition("attachment", 'rép"ort.pdf')).toBe(`attachment; filename="rep_ort.pdf"; filename*=UTF-8''r%C3%A9p%22ort.pdf`);
  });
});
