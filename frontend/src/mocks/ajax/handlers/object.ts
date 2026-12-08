import { createMockObject, getObjectData, objectKey } from "@/mocks/data/objects"
import { BucketObject } from "@/types/Object"
import { camelToSnake, snakeToCamel } from "@/utils/object"
import { rest } from "msw"



function findObject(objects: BucketObject[], bucketName: string, objectName: string, showDeleted: boolean) {
	return objects.find(object =>
		object.bucket == bucketName
		&& object.name == objectName
		&& (showDeleted || !object.deleted)
	)
}

function canShowDeleted(url: URL): boolean {
	return url.searchParams.get("show_deleted") == "true"
}

const handlers = [

	/** INDEX */
	rest.get("*/api/connection/:connectionId/obj/:bucketName/object", (req, res, ctx) => {
		const { objects } = getObjectData(req.params.connectionId as string)
		const bucketName = req.params.bucketName as string
		const showDeleted = canShowDeleted(req.url)
		const result = objects.filter(object =>
			object.bucket == bucketName && (showDeleted || !object.deleted)
		)
		return res(
			ctx.status(200),
			ctx.json(camelToSnake(result)),
		)
	}),

	/** DOWNLOAD CONTENT */
	rest.get("*/api/connection/:connectionId/obj/:bucketName/object/:objectName/content", (req, res, ctx) => {
		const { objects, contents } = getObjectData(req.params.connectionId as string)
		const bucketName = req.params.bucketName as string
		const objectName = req.params.objectName as string
		const object = findObject(objects, bucketName, objectName, canShowDeleted(req.url))
		if (!object) return res(ctx.status(404), ctx.json({ error: "object not found" }))
		const content = contents.get(objectKey(bucketName, objectName))
		if (!content) return res(ctx.status(404), ctx.json({ error: "object content not found" }))
		return res(
			ctx.status(200),
			ctx.set("Content-Length", String(content.blob.size)),
			ctx.set("Content-Type", content.blob.type || "application/octet-stream"),
			ctx.body(content.blob),
		)
	}),

	/** GET */
	rest.get("*/api/connection/:connectionId/obj/:bucketName/object/:objectName", (req, res, ctx) => {
		const { objects } = getObjectData(req.params.connectionId as string)
		const bucketName = req.params.bucketName as string
		const objectName = req.params.objectName as string
		const object = findObject(objects, bucketName, objectName, canShowDeleted(req.url))
		if (!object) return res(ctx.status(404), ctx.json({ error: "object not found" }))
		return res(
			ctx.status(200),
			ctx.json(camelToSnake(object)),
		)
	}),

	/** UPDATE METADATA */
	rest.post("*/api/connection/:connectionId/obj/:bucketName/object/:objectName", async (req, res, ctx) => {
		const { objects, contents } = getObjectData(req.params.connectionId as string)
		const bucketName = req.params.bucketName as string
		const objectName = req.params.objectName as string
		const object = findObject(objects, bucketName, objectName, canShowDeleted(req.url))
		if (!object) return res(ctx.status(404), ctx.json({ error: "object not found" }))

		const meta = snakeToCamel(await req.json()) as Partial<BucketObject>
		const newName = meta.name || objectName
		const renamed = newName != objectName
		const duplicate = renamed && objects.some(item =>
			item.bucket == bucketName && item.name == newName && !item.deleted
		)
		if (duplicate) return res(ctx.status(409), ctx.json({ error: "object already exists" }))

		if (renamed) {
			const oldKey = objectKey(bucketName, objectName)
			const content = contents.get(oldKey)
			contents.delete(oldKey)
			if (content) contents.set(objectKey(bucketName, newName), content)
		}

		object.name = newName
		object.description = meta.description
		object.headers = meta.headers
		object.metadata = meta.metadata
		object.opts = meta.opts
		object.mtime = new Date().toISOString()

		return res(
			ctx.status(200),
			ctx.json(camelToSnake(object)),
		)
	}),

	/** UPLOAD CONTENT */
	rest.post("*/api/connection/:connectionId/obj/:bucketName/object/:objectName/content", async (req, res, ctx) => {
		const { objects, contents } = getObjectData(req.params.connectionId as string)
		const bucketName = req.params.bucketName as string
		const objectName = req.params.objectName as string

		const contentType = req.headers.get("content-type")
		if (!contentType?.startsWith("multipart/form-data")) {
			return res(ctx.status(422), ctx.json({ error: "payload is required" }))
		}
		const request = new Response(await req.arrayBuffer(), {
			headers: { "Content-Type": contentType },
		})
		const formData = await request.formData()
		const payload = formData.get("payload")
		if (!(payload instanceof Blob)) {
			return res(ctx.status(422), ctx.json({ error: "payload is required" }))
		}

		const blob = new Blob([await payload.arrayBuffer()], {
			type: payload.type || "application/octet-stream",
		})
		const index = objects.findIndex(object =>
			object.bucket == bucketName && object.name == objectName
		)
		const object = createMockObject(bucketName, objectName, blob)
		if (index == -1) objects.push(object)
		else objects[index] = object
		contents.set(objectKey(bucketName, objectName), { blob })

		return res(ctx.status(200))
	}),

	/** DELETE */
	rest.delete("*/api/connection/:connectionId/obj/:bucketName/object/:objectName", (req, res, ctx) => {
		const { objects, contents } = getObjectData(req.params.connectionId as string)
		const bucketName = req.params.bucketName as string
		const objectName = req.params.objectName as string
		const object = findObject(objects, bucketName, objectName, canShowDeleted(req.url))
		if (!object) return res(ctx.status(404), ctx.json({ error: "object not found" }))

		object.deleted = true
		object.size = 0
		object.chunks = 0
		object.mtime = new Date().toISOString()
		contents.delete(objectKey(bucketName, objectName))

		return res(ctx.status(200))
	}),
]

export default handlers
