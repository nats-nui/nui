import { BucketObject } from "@/types/Object"
import { objectStoreNames } from "./objectStores"



export interface MockObjectContent {
	blob: Blob
}

const objectExtensions = ["txt", "json", "png", "pdf", "bin"]

export const objects: BucketObject[] = objectStoreNames.flatMap(bucket => {
	const bucketObjects = Array.from({ length: 5 }, (_, index) => {
		const name = `object-${index + 1}.${objectExtensions[index]}`
		return createMockObject(bucket, name, createMockContent(bucket, index))
	})
	const deletedObject = {
		...createMockObject(bucket, "deleted-object.txt", new Blob()),
		size: 0,
		chunks: 0,
		deleted: true,
	}
	return [...bucketObjects, deletedObject]
})

export const objectContents = new Map<string, MockObjectContent>()

objects.forEach(object => {
	if (object.deleted) return
	const index = Number(object.name.match(/\d+/)?.[0] ?? 1) - 1
	objectContents.set(objectKey(object.bucket, object.name), {
		blob: createMockContent(object.bucket, index),
	})
})

const dataByConnection = new Map<string, { objects: BucketObject[], contents: Map<string, MockObjectContent> }>()

export function getObjectData(connectionId: string) {
	let data = dataByConnection.get(connectionId)
	if (!data) {
		data = {
			objects: objects.map(object => structuredClone(object)),
			contents: new Map(objectContents),
		}
		dataByConnection.set(connectionId, data)
	}
	return data
}

export function removeStoreObjects(connectionId: string, bucket: string) {
	const data = getObjectData(connectionId)
	for (const object of data.objects) {
		if (object.bucket == bucket) data.contents.delete(objectKey(bucket, object.name))
	}
	data.objects = data.objects.filter(object => object.bucket != bucket)
}

export function objectKey(bucket: string, name: string): string {
	return `${bucket}/${name}`
}

export function createMockObject(bucket: string, name: string, content: Blob): BucketObject {
	const chunks = Math.max(1, Math.ceil(content.size / (128 * 1024)))
	return {
		name,
		bucket,
		nuid: `mock-${bucket}-${name}`.replace(/[^a-zA-Z0-9-]/g, "-"),
		size: content.size,
		mtime: new Date().toISOString(),
		chunks,
		digest: `SHA-256=mock-${content.size}-${name}`,
		description: `Mock object ${name}`,
		headers: {
			"Content-Type": [content.type || "application/octet-stream"],
		},
		metadata: {
			source: "mock",
			environment: "development",
		},
		opts: {
			chunkSize: 128 * 1024,
		},
		deleted: false,
	}
}

function createMockContent(bucket: string, index: number): Blob {
	switch (index) {
		case 0:
			return new Blob([`mock object 1 for ${bucket}`], { type: "text/plain" })
		case 1:
			return new Blob([JSON.stringify({ bucket, index }, null, 2)], { type: "application/json" })
		case 2:
			return createMockPng()
		case 3:
			return createMockPdf(`Mock PDF object for ${bucket}`)
		default:
			return new Blob([`mock object ${index + 1} for ${bucket}`], { type: "application/octet-stream" })
	}
}

function createMockPng(): Blob {
	const base64 = "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAB/klEQVR42u3dIZLCQBAF0BwCjeAEaA7AJbgvh8AhEBgEBgmFDRQUVGame/JEr/u1tT9vCZs02eFwPN/NfGd4frlcb3+PfO48AAAoEAAFAqBAABQIgAIBUCAACgRAgQAoEAAFAqBAABQIgAK7BmDsA/gNcgpQIAAKBECBACgQAAUCoEAAFAiAAgFQIAAKBCDiD7BbrEIMAAAAAAAAANgHqDvjA3HabF9mv1xPPuPvax8gyCtAKwBOAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAUPoefisALXcL0u0DAPB5ut8HACDgKwAAADQD8O6g9TYl31ACkPjgA9A5gBp/UgKQ+OAD0CmAmheV0gOY8t15rb8CIl1VBAAAAAAAAAAAAAAAAAAAAACATPsAAMx8HwAApwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHw0zEfDAAAAAAA8H8DzAfy/AI+I8YwgAAAAAAAAAPgGIOrFGwAqAIh89Q6AwgCiX74FoCCADNfvASgEIMsNHAAAAAAAAAAAAAAAAAAAgMYAsk7J+/KR7+HbB6iwXVRyi8cpAAAAAABAHgB5AOQBkAdAHgB5AOQBkAdAHgB5AOQBkAdAHgB5AOQBkLcPYOwDyDsFyAMgD4A8APIAyAMgD4A8APIAyAMgD4A8APIAyAMg//s8AE4kKvop7/2aAAAAAElFTkSuQmCC"
	const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0))
	return new Blob([bytes], { type: "image/png" })
}

function createMockPdf(text: string): Blob {
	const escapedText = text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")
	const stream = `BT /F1 18 Tf 50 750 Td (${escapedText}) Tj ET`
	const body = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
		`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
	]

	let pdf = "%PDF-1.4\n"
	const offsets = body.map((item, index) => {
		const offset = pdf.length
		pdf += `${index + 1} 0 obj\n${item}\nendobj\n`
		return offset
	})
	const xrefOffset = pdf.length
	pdf += `xref\n0 ${body.length + 1}\n`
	pdf += "0000000000 65535 f \n"
	pdf += offsets.map(offset => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")
	pdf += `trailer\n<< /Size ${body.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`

	return new Blob([pdf], { type: "application/pdf" })
}
