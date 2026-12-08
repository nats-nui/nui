import { buildStore } from "@/stores/docs/utils/factory"
import { DOC_TYPE, EDIT_STATE } from "@/types"
import { ObjectStoreRef } from "@/types/ObjectStore"
import { BucketObject } from "@/types/Object"
import { ObjectsState, ObjectsStore } from ".."
import { ObjectState, ObjectStore } from "../detail"



export function buildObjects(connectionId: string, bucket: ObjectStoreRef) {
	if (!connectionId || !bucket) {
		console.error("no param")
		return null
	}
	return buildStore({
		type: DOC_TYPE.OBJECTS,
		connectionId,
		bucket,
	} as ObjectsState) as ObjectsStore
}

export function buildObject(connectionId: string, bucket: ObjectStoreRef, object: BucketObject) {
	if (!connectionId || !bucket || !object) {
		console.error("no param")
		return null
	}
	return buildStore({
		type: DOC_TYPE.OBJECT,
		editState: EDIT_STATE.READ,
		connectionId,
		bucket,
		object,
	} as ObjectState) as ObjectStore
}

export function buildObjectNew(connectionId: string, bucket: ObjectStoreRef, file: File, allObjects?: BucketObject[]) {
	if (!connectionId || !bucket || !file) {
		console.error("no param")
		return null
	}
	const object: BucketObject = {
		name: buildUniqueObjectName(file.name, allObjects),
		bucket: bucket.bucket,
		nuid: null,
		size: file.size,
		mtime: null,
		chunks: 0,
		description: "",
		headers: file.type ? { "Content-Type": [file.type] } : {},
		metadata: {},
		opts: {},
	}
	return buildStore({
		type: DOC_TYPE.OBJECT,
		editState: EDIT_STATE.NEW,
		connectionId,
		bucket,
		object,
		uploadFile: file,
	} as ObjectState) as ObjectStore
}

/**
 * Restituisce un nome univoco aggiungendo un indice incrementale se `name` esiste gia' in `allObjects`.
 */
function buildUniqueObjectName(name: string, allObjects?: BucketObject[]): string {
	if (!allObjects?.length) return name
	const existingNames = new Set(allObjects.map(object => object.name))
	if (!existingNames.has(name)) return name

	const lastSlash = name.lastIndexOf("/")
	const lastDot = name.lastIndexOf(".")
	const hasExtension = lastDot > lastSlash + 1
	const base = hasExtension ? name.slice(0, lastDot) : name
	const extension = hasExtension ? name.slice(lastDot) : ""

	let index = 1
	let candidate = `${base}_${index}${extension}`
	while (existingNames.has(candidate)) {
		index++
		candidate = `${base}_${index}${extension}`
	}
	return candidate
}
