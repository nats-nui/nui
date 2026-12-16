import { buildStore } from "@/stores/docs/utils/factory"
import { DOC_TYPE, EDIT_STATE } from "@/types"
import { ObjectStoreState } from "@/types/ObjectStore"
import { STORAGE } from "@/types/Stream"
import { VIEW_SIZE } from "@priolo/jack"
import { ObjectStoresStore } from ".."
import { ObjectStoreDetailStore } from "../detail"

export function buildObjectStores(connectionId: string) {
	return buildStore<ObjectStoresStore>({ type: DOC_TYPE.OBJECT_STORES, connectionId })
}

export function buildObjectStore(connectionId: string, objectStore: ObjectStoreState) {
	return buildStore<ObjectStoreDetailStore>({ type: DOC_TYPE.OBJECT_STORE, connectionId, objectStore, editState: EDIT_STATE.READ })
}

export function buildObjectStoreNew(connectionId: string) {
	const objectStore: ObjectStoreState = {
		bucket: "", description: "", ttl: 0, storageType: STORAGE.FILE, replicas: 1,
		sealed: false, size: 0, backingStore: "JetStream", metadata: null, compressed: false,
		config: { bucket: "", storage: STORAGE.FILE, numReplicas: 1 },
	}
	return buildStore<ObjectStoreDetailStore>({
		type: DOC_TYPE.OBJECT_STORE, connectionId, objectStore, editState: EDIT_STATE.NEW,
		size: VIEW_SIZE.NORMAL, sizeForce: true,
	})
}
