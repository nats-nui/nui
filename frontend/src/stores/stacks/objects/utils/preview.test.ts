import { CnnObject } from "@/types/Object"
import { describe, expect, it } from "vitest"
import {
	OBJECT_PREVIEW_MAX_SIZE,
	canPreviewObject,
	getObjectPreviewKind,
} from "./preview"



function object(name: string, size = 1, contentType?: string): CnnObject {
	return {
		name,
		size,
		bucket: "bucket",
		nuid: "nuid",
		mtime: "",
		chunks: 1,
		headers: contentType ? { "Content-Type": [contentType] } : undefined,
	}
}

describe("getObjectPreviewKind", () => {
	it.each([
		["photo.jpg", "image/jpeg", "image"],
		["document.bin", "application/pdf", "pdf"],
		["data.bin", "application/json; charset=utf-8", "text"],
		["README.bin", "text/markdown", "text"],
	] as const)("classifies %s from MIME", (name, mime, expected) => {
		expect(getObjectPreviewKind(object(name), mime)).toBe(expected)
	})

	it.each([
		["photo.PNG", "image"],
		["document.pdf", "pdf"],
		["README.md", "text"],
		["config.yaml", "text"],
	] as const)("falls back to the %s extension", (name, expected) => {
		expect(getObjectPreviewKind(object(name), "application/octet-stream")).toBe(expected)
	})

	it("uses the metadata Content-Type when the Blob MIME is generic", () => {
		expect(getObjectPreviewKind(
			object("content.bin", 1, "text/plain; charset=utf-8"),
			"application/octet-stream",
		)).toBe("text")
	})

	it.each([
		["drawing.svg", "image/svg+xml"],
		["program.exe", "application/octet-stream"],
	] as const)("does not render active or binary content", (name, mime) => {
		expect(getObjectPreviewKind(object(name), mime)).toBe("unsupported")
	})
})

describe("canPreviewObject", () => {
	it("allows files at the preview limit", () => {
		expect(canPreviewObject(object("file.txt", OBJECT_PREVIEW_MAX_SIZE))).toBe(true)
	})

	it("rejects files over the preview limit", () => {
		expect(canPreviewObject(object("file.txt", OBJECT_PREVIEW_MAX_SIZE + 1))).toBe(false)
	})
})
