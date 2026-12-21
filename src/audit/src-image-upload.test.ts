import { describe, expect, it } from "vitest";
import { fileToCompressedDataUrl } from "@/lib/imageUpload";

function fakeFile(type: string, size: number): File {
  return { type, size } as unknown as File;
}

describe("fileToCompressedDataUrl: validaciones previas al navegador", () => {
  it("rechaza archivos que no son imagen", async () => {
    await expect(fileToCompressedDataUrl(fakeFile("text/plain", 10))).rejects.toThrow(
      "Selecciona una imagen JPG, PNG o WEBP",
    );
    await expect(fileToCompressedDataUrl(fakeFile("application/pdf", 10))).rejects.toThrow(
      "Selecciona una imagen JPG, PNG o WEBP",
    );
  });

  it("rechaza imágenes mayores a 8 MB antes de leerlas", async () => {
    await expect(
      fileToCompressedDataUrl(fakeFile("image/png", 8 * 1024 * 1024 + 1)),
    ).rejects.toThrow("La imagen supera el máximo de 8 MB");
  });
});
