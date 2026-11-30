import { buildStore } from "@/stores/docs/utils/factory"
import { DOC_TYPE } from "@/types"
import { BucketState } from "@/types/Bucket"
import { CnnObject } from "@/types/Object"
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

export function buildObject(connectionId: string, bucket: BucketState, object: CnnObject) {
	if (!connectionId || !bucket || !object) {
		console.error("no param")
		return null
	}
	return buildStore({
		type: DOC_TYPE.OBJECT,
		connectionId,
		bucket,
		object,
	} as ObjectState) as ObjectStore
}
