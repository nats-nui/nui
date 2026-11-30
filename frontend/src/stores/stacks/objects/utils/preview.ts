import { CnnObject } from "@/types/Object"



export const OBJECT_PREVIEW_MAX_SIZE = 5 * 1024 * 1024
export const OBJECT_TEXT_PREVIEW_MAX_SIZE = 256 * 1024

export type ObjectPreviewKind = "image" | "pdf" | "text" | "unsupported"

const IMAGE_EXTENSIONS = new Set(["avif", "bmp", "gif", "jpeg", "jpg", "png", "webp"])
const TEXT_EXTENSIONS = new Set([
	"c", "cfg", "conf", "cpp", "css", "csv", "go", "h", "htm", "html", "ini",
	"java", "js", "json", "jsx", "log", "md", "properties", "ps1", "py", "rs",
	"scss", "sh", "sql", "toml", "ts", "tsx", "txt", "xml", "yaml", "yml",
])

function normalizeMime(mime?: string): string {
	return mime?.split(";")[0].trim().toLowerCase()
}

function extensionOf(name: string): string {
	const extension = name.toLowerCase().match(/\.([^.\/\\]+)$/)?.[1]
	return extension ?? ""
}

function kindFromMime(mime?: string): ObjectPreviewKind | null {
	const normalized = normalizeMime(mime)
	if (!normalized || normalized == "application/octet-stream") return null
	if (normalized == "image/svg+xml") return "unsupported"
	if (normalized.startsWith("image/")) return "image"
	if (normalized == "application/pdf") return "pdf"
	if (
		normalized.startsWith("text/")
		|| normalized == "application/json"
		|| normalized == "application/xml"
		|| normalized == "application/javascript"
		|| normalized == "application/x-javascript"
		|| normalized == "application/yaml"
		|| normalized.endsWith("+json")
		|| normalized.endsWith("+xml")
	) return "text"
	return null
}

function kindFromExtension(name: string): ObjectPreviewKind | null {
	const extension = extensionOf(name)
	if (extension == "pdf") return "pdf"
	if (IMAGE_EXTENSIONS.has(extension)) return "image"
	if (TEXT_EXTENSIONS.has(extension)) return "text"
	if (extension == "svg") return "unsupported"
	return null
}

function headerMime(object: CnnObject): string {
	const entry = Object.entries(object.headers ?? {}).find(([name]) =>
		name.toLowerCase() == "content-type"
	)
	return entry?.[1]?.[0]
}

export function getObjectPreviewKind(object: CnnObject, blobMime?: string): ObjectPreviewKind {
	const kindFromBlob = kindFromMime(blobMime)
	if (kindFromBlob) return kindFromBlob

	const kindFromHeader = kindFromMime(headerMime(object))
	if (kindFromHeader) return kindFromHeader

	return kindFromExtension(object.name) ?? "unsupported"
}

export function canPreviewObject(object: CnnObject): boolean {
	return object.size <= OBJECT_PREVIEW_MAX_SIZE
}
