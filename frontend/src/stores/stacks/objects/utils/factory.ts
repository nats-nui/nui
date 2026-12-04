import { buildStore } from "@/stores/docs/utils/factory"
import { DOC_TYPE, EDIT_STATE } from "@/types"
import { BucketState } from "@/types/Bucket"
import { BucketObject } from "@/types/Object"
import { ObjectsState, ObjectsStore } from ".."
import { ObjectState, ObjectStore } from "../detail"



export function buildObjects(connectionId: string, bucket: BucketState) {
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

export function buildObject(connectionId: string, bucket: BucketState, object: BucketObject) {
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

export function buildObjectNew(connectionId: string, bucket: BucketState, file: File) {
	if (!connectionId || !bucket || !file) {
		console.error("no param")
		return null
	}
	const object: BucketObject = {
		name: file.name,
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
