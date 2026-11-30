import { CnnObject } from "@/types/Object"
import { buckets } from "./buckets"



export interface MockObjectContent {
	blob: Blob
}

export const objects: CnnObject[] = buckets.flatMap(bucket =>
	Array.from({ length: 5 }, (_, index) => {
		const name = `object-${index + 1}.${index === 0 ? "txt" : index === 1 ? "json" : "bin"}`
		return createMockObject(bucket.bucket, name, new Blob([
			index === 1
				? JSON.stringify({ bucket: bucket.bucket, index })
				: `mock object ${index + 1} for ${bucket.bucket}`,
		], { type: index === 1 ? "application/json" : "application/octet-stream" }))
	})
)

export const objectContents = new Map<string, MockObjectContent>()

objects.forEach(object => {
	const bucket = buckets.find(bucket => bucket.bucket == object.bucket)
	const index = Number(object.name.match(/\d+/)?.[0] ?? 1) - 1
	objectContents.set(objectKey(object.bucket, object.name), {
		blob: new Blob([
			index === 1
				? JSON.stringify({ bucket: bucket?.bucket, index })
				: `mock object ${index + 1} for ${object.bucket}`,
		], { type: index === 1 ? "application/json" : "application/octet-stream" }),
	})
})

export function objectKey(bucket: string, name: string): string {
	return `${bucket}/${name}`
}

export function createMockObject(bucket: string, name: string, content: Blob): CnnObject {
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
