import { ObjectStoreConfig, ObjectStoreState } from "@/types/ObjectStore"
import { STORAGE } from "@/types/Stream"

export const objectStoreNames = ["documents", "images", "archives"]
const storesByConnection = new Map<string, ObjectStoreState[]>()

export function stateFromConfig(config: ObjectStoreConfig): ObjectStoreState {
	return {
		bucket: config.bucket,
		description: config.description ?? "",
		ttl: config.maxAge ?? 0,
		storageType: config.storage ?? STORAGE.FILE,
		replicas: config.numReplicas ?? 1,
		sealed: false,
		size: 0,
		backingStore: "JetStream",
		metadata: config.metadata ?? null,
		compressed: config.compression ?? false,
		config,
	}
}

export function getObjectStores(connectionId: string): ObjectStoreState[] {
	let stores = storesByConnection.get(connectionId)
	if (!stores) {
		stores = objectStoreNames.map(bucket => stateFromConfig({ bucket, storage: STORAGE.FILE, numReplicas: 1 }))
		storesByConnection.set(connectionId, stores)
	}
	return stores
}
